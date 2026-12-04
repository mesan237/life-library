// Model-provider port (M1 spec, "Ports to the outside world"): the only code that
// talks to an AI provider. The gateway (./index.ts) is its only caller.
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import {
  APICallError,
  generateText,
  JSONParseError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  RetryError,
  TypeValidationError,
  type LanguageModel,
  type LanguageModelUsage,
} from "ai";
import type * as z from "zod";

export type ModelUsage = { inputTokens: number; outputTokens: number };

export type ModelRequest = {
  /** The task name, for providers that route or log by task. */
  task: string;
  /** "provider:model", e.g. "anthropic:claude-haiku-5-5". */
  model: string;
  system: string;
  prompt: string;
  /** The schema sent to the provider for structured output; the gateway validates the result again. */
  schema: z.ZodType;
  maxOutputTokens: number;
  reasoning: "low" | "medium";
};

/**
 * What a call produced. `transient` covers timeouts, rate limits and 5xx errors;
 * `invalid_output` is output that is not valid JSON or does not match the schema;
 * `refused` is a model declining to answer.
 */
export type ModelResponse =
  | { ok: true; output: unknown; usage: ModelUsage }
  | { ok: false; failure: "transient" | "invalid_output" | "refused"; usage: ModelUsage };

export type ModelProvider = {
  generate(request: ModelRequest): Promise<ModelResponse>;
};

const NO_USAGE: ModelUsage = { inputTokens: 0, outputTokens: 0 };

function toUsage(usage: LanguageModelUsage | undefined): ModelUsage {
  return { inputTokens: usage?.inputTokens ?? 0, outputTokens: usage?.outputTokens ?? 0 };
}

export type ProviderKeys = {
  googleApiKey?: string | undefined;
  anthropicApiKey?: string | undefined;
};

/** Resolves "provider:model" to an AI SDK model: Google (development) and Anthropic (beta). */
export function sdkModels(keys: ProviderKeys): (ref: string) => LanguageModel {
  const google = keys.googleApiKey ? createGoogleGenerativeAI({ apiKey: keys.googleApiKey }) : null;
  const anthropic = keys.anthropicApiKey ? createAnthropic({ apiKey: keys.anthropicApiKey }) : null;
  return (ref) => {
    const [provider, id = ""] = ref.split(":", 2);
    if (provider === "google" && google) return google(id);
    if (provider === "anthropic" && anthropic) return anthropic(id);
    throw new Error(`No API key configured for model ${ref}`);
  };
}

/** The production adapter, built on the Vercel AI SDK. */
export function createAiSdkProvider(languageModel: (ref: string) => LanguageModel): ModelProvider {
  return {
    async generate(request) {
      try {
        const result = await generateText({
          model: languageModel(request.model),
          instructions: request.system,
          prompt: request.prompt,
          output: Output.object({ schema: request.schema }),
          maxOutputTokens: request.maxOutputTokens,
          reasoning: request.reasoning,
          // Retries are scheduled by the Processing module (AI spec §4).
          maxRetries: 0,
          timeout: 60_000,
        });
        const usage = toUsage(result.usage);
        if (result.finishReason === "content-filter")
          return { ok: false, failure: "refused", usage };
        return { ok: true, output: result.output, usage };
      } catch (error) {
        const usage = toUsage((error as { usage?: LanguageModelUsage } | null)?.usage);
        if (
          NoObjectGeneratedError.isInstance(error) ||
          NoOutputGeneratedError.isInstance(error) ||
          TypeValidationError.isInstance(error) ||
          JSONParseError.isInstance(error)
        ) {
          return { ok: false, failure: "invalid_output", usage };
        }
        if (APICallError.isInstance(error) || RetryError.isInstance(error)) {
          return { ok: false, failure: "transient", usage };
        }
        // Timeouts, network failures and anything unexpected are treated as transient.
        return { ok: false, failure: "transient", usage: NO_USAGE };
      }
    },
  };
}
