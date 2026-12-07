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
export { echoProvider } from "./dev-provider";
export { summarize, type SummarizeInput } from "./tasks/summarize";
export { categorize, type CategorizeInput } from "./tasks/categorize";
export {
  extractClaims,
  storedRiskLevel,
  type ExtractedClaims,
  type RiskLevel,
} from "./tasks/extract-claims";
export { contentBlock, type Language, type TaskDefinition, type UserContext } from "./task";

/** Reason codes the gateway returns (AI spec §4). */
export type GatewayFailure = "ai_off" | "provider_error" | "invalid_output" | "model_refused";

export type TaskResult<Output> =
  { ok: true; value: Output; promptVersion: string } | { ok: false; reason: GatewayFailure };

export type GatewayDependencies = {
  db: Database;
  clock: Clock;
  provider: ModelProvider;
  models: ModelConfig;
};

export async function runTask<Input, Output>(
  { db, clock, provider, models }: GatewayDependencies,
  task: TaskDefinition<Input, Output>,
  input: Input,
  user: UserContext
): Promise<TaskResult<Output>> {
  // Nothing is sent to the provider when the user turned AI off (story 8).
  if (!user.aiEnabled) return { ok: false, reason: "ai_off" };

  const { system, prompt } = task.prompt(input, user);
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
