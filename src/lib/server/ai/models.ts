// Which model each task uses, and what it costs (AI spec §1, "Model configuration"; P6, P32).
// Domain code never names a provider or model: it comes from AI_MODEL.

/** USD per million tokens. Sources: docs/research/ai-and-evidence-apis.md (2026-12-04). */
export const PRICES: Record<string, { input: number; output: number }> = {
  // Free tier during development; priced as the paid tier so quotas behave as in the beta.
  "google:gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "anthropic:claude-haiku-5-5": { input: 0.1, output: 0.5 },
  // A stand-in for local development without an API key (PGlite only). Priced like
  // Haiku so budget checks behave as in the beta; it reports no tokens, so it never spends.
  "fake:echo": { input: 0.1, output: 0.5 },
};

export type ModelConfig = {
  /** "provider:model" used by every task, e.g. "anthropic:claude-haiku-5-5". */
  model: string;
};

/** Reads AI_MODEL; throws at start-up for a model with no known price. */
export function parseModelConfig(value: string | undefined): ModelConfig {
  const model = value?.trim() ?? "";
  if (!model) throw new Error("AI_MODEL is not set, e.g. google:gemini-2.5-flash-lite");
  if (!(model in PRICES))
    throw new Error(`AI_MODEL ${model} has no price in src/lib/server/ai/models.ts`);
  return { model };
}

/** Estimated cost of one call in USD. Output tokens include reasoning tokens. */
export function estimateCost(model: string, usage: { inputTokens: number; outputTokens: number }) {
  const price = PRICES[model] ?? { input: 0, output: 0 };
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}
