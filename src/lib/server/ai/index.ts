// AI gateway (ARCHITECTURE, principle 4; AI spec §1): every model call goes through
// `runTask`. It refuses calls when AI is off, picks the model from configuration,
// validates output with Zod, and meters every call. It never throws for an
// expected failure.
import { randomUUID } from "node:crypto";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { aiUsage } from "../db/schema";
import { log } from "../log";
import { echoProvider } from "./dev-provider";
import { spentThisMonth, type AiLimits } from "./limits";
import { estimateCost, type ModelConfig } from "./models";
import { createAiSdkProvider, sdkModels, type ModelProvider, type ProviderKeys } from "./provider";
import type { TaskDefinition, UserContext } from "./task";

export {
  createAiSdkProvider,
  sdkModels,
  type ModelProvider,
  type ModelRequest,
  type ProviderKeys,
} from "./provider";
export { parseModelConfig, type ModelConfig } from "./models";
export {
  DEFAULT_LIMITS,
  getQuotaStatus,
  monthStart,
  nextMonthStart,
  parseAiLimits,
  type AiLimits,
  type QuotaStatus,
} from "./limits";
export { echoProvider } from "./dev-provider";
export { summarize, type SummarizeInput } from "./tasks/summarize";
export { categorize, type CategorizeInput } from "./tasks/categorize";
export {
  capContent,
  CONTENT_TOKEN_CAP,
  extractDiscoveries,
  MAX_DISCOVERIES,
  type ExtractDiscoveriesInput,
  type ExtractedDiscoveries,
} from "./tasks/extract-discoveries";
export { looksEnglish, writeQueries, type WriteQueriesInput } from "./tasks/write-queries";
export {
  assessClaim,
  assessmentIsValid,
  doses,
  type AssessCandidate,
  type AssessClaimInput,
  type Assessment,
  type Verdict,
} from "./tasks/assess-claim";
export {
  extractClaims,
  storedRiskLevel,
  type ExtractedClaims,
  type RiskLevel,
} from "./tasks/extract-claims";
export { assessPracticeRisk, type AssessPracticeRiskInput } from "./tasks/assess-practice-risk";
export {
  hasDose,
  suggestPractices,
  type SuggestClaim,
  type Suggestion,
  type SuggestPracticesInput,
} from "./tasks/suggest-practices";
export {
  askLibrary,
  MARKER,
  type AskDiscovery,
  type AskLibraryInput,
  type LibraryAnswer,
} from "./tasks/ask-library";
export { contentBlock, type Language, type TaskDefinition, type UserContext } from "./task";

/** Reason codes the gateway returns (AI spec §4). */
export type GatewayFailure =
  | "ai_off"
  | "account_deletion"
  | "quota_reached"
  | "global_cap_reached"
  | "provider_error"
  | "invalid_output"
  | "model_refused";

export type TaskResult<Output> =
  { ok: true; value: Output; promptVersion: string } | { ok: false; reason: GatewayFailure };

export type GatewayDependencies = {
  db: Database;
  clock: Clock;
  provider: ModelProvider;
  models: ModelConfig;
  limits: AiLimits;
};

/** Rough tokens for a prompt: 3 characters per token, on the cautious side of the usual 4. */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

export async function runTask<Input, Output>(
  { db, clock, provider, models, limits }: GatewayDependencies,
  task: TaskDefinition<Input, Output>,
  input: Input,
  user: UserContext
): Promise<TaskResult<Output>> {
  // Nothing is sent to the provider for an account scheduled for deletion (ticket 22)
  // or when the user turned AI off (story 8).
  if (user.deletionScheduled) return { ok: false, reason: "account_deletion" };
  if (!user.aiEnabled) return { ok: false, reason: "ai_off" };

  const { system, prompt } = task.prompt(input, user);

  // Refuse a call that could take the user or everyone over budget (AI spec §5):
  // its worst case is the whole prompt plus the task's output-token limit.
  const now = clock.now();
  const worstCase = estimateCost(models.model, {
    inputTokens: estimateTokens(system) + estimateTokens(prompt),
    outputTokens: task.maxOutputTokens,
  });
  const [userSpent, globalSpent] = await Promise.all([
    spentThisMonth(db, now, user.id),
    spentThisMonth(db, now),
  ]);
  if (globalSpent + worstCase > limits.globalMonthlyCapUsd) {
    // The operator's alert (M1 spec, "Quota and spending"): AI work pauses for everyone.
    log.error("ai.global_cap_reached", { capUsd: limits.globalMonthlyCapUsd, task: task.name });
    return { ok: false, reason: "global_cap_reached" };
  }
  if (userSpent + worstCase > limits.userMonthlyBudgetUsd)
    return { ok: false, reason: "quota_reached" };

  const response = await provider.generate({
    task: task.name,
    model: models.model,
    system,
    prompt,
    schema: task.wireSchema,
    maxOutputTokens: task.maxOutputTokens,
    reasoning: task.reasoning,
  });

  let result: TaskResult<Output>;
  if (!response.ok) {
    const reason = {
      transient: "provider_error",
      invalid_output: "invalid_output",
      refused: "model_refused",
    } as const;
    result = { ok: false, reason: reason[response.failure] };
  } else {
    const parsed = task.schema.safeParse(response.output);
    result =
      parsed.success && (task.check?.(parsed.data, input) ?? true)
        ? { ok: true, value: parsed.data, promptVersion: task.promptVersion }
        : { ok: false, reason: "invalid_output" };
  }

  await db.insert(aiUsage).values({
    id: randomUUID(),
    userId: user.id,
    task: task.name,
    model: models.model,
    inputTokens: response.usage.inputTokens,
    outputTokens: response.usage.outputTokens,
    costUsd: estimateCost(models.model, response.usage),
    outcome: result.ok ? "ok" : result.reason,
    createdAt: clock.now(),
  });
  if (!result.ok) log.warn("ai.task_failed", { task: task.name, reason: result.reason });
  return result;
}

/**
 * The provider for the configured model. "fake:echo" is accepted only for local
 * development with PGlite, so a stand-in can never answer real users.
 */
export function createModelProvider(
  models: ModelConfig,
  keys: ProviderKeys,
  { allowFake }: { allowFake: boolean }
): ModelProvider {
  if (models.model.startsWith("fake:")) {
    if (!allowFake) throw new Error("AI_MODEL fake:echo is only allowed with a PGlite database");
    return echoProvider;
  }
  return createAiSdkProvider(sdkModels(keys));
}
