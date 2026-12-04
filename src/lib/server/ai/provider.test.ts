import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import * as z from "zod";
import { createAiSdkProvider, type ModelRequest } from "./provider";

const request: ModelRequest = {
  task: "summarize",
  model: "anthropic:claude-haiku-5-5",
  system: "system",
  prompt: "prompt",
  schema: z.object({ summary: z.string() }),
  maxOutputTokens: 400,
  reasoning: "low",
};

const usage = {
  inputTokens: { total: 120, noCache: 120, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 30, text: 25, reasoning: 5 },
};

function providerReturning(text: string, finish: "stop" | "content-filter" = "stop") {
  const model = new MockLanguageModelV4({
    doGenerate: () =>
      Promise.resolve({
        content: [{ type: "text", text }],
        finishReason: { unified: finish, raw: undefined },
        usage,
        warnings: [],
      }),
  });
  return createAiSdkProvider(() => model);
}

describe("AI SDK adapter", () => {
  it("returns parsed output with token usage, reasoning included", async () => {
    const provider = providerReturning('{"summary":"A summary."}');
    expect(await provider.generate(request)).toEqual({
      ok: true,
      output: { summary: "A summary." },
      usage: { inputTokens: 120, outputTokens: 30 },
    });
  });

  it("reports text that is not JSON as invalid output", async () => {
    const result = await providerReturning("Sorry, here is some prose.").generate(request);
    expect(result).toMatchObject({ ok: false, failure: "invalid_output" });
  });

  it("reports JSON that does not match the schema as invalid output", async () => {
    const result = await providerReturning('{"text":"wrong field"}').generate(request);
    expect(result).toMatchObject({ ok: false, failure: "invalid_output" });
  });

  it("reports a content-filter finish as a refusal", async () => {
    const result = await providerReturning("", "content-filter").generate(request);
    expect(result).toMatchObject({ ok: false, failure: "refused" });
  });

  it("reports provider errors such as rate limits as transient", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: () =>
        Promise.reject(
          new APICallError({
            message: "rate limited",
            url: "https://api.example.com",
            requestBodyValues: {},
            statusCode: 429,
            isRetryable: true,
          })
        ),
    });
    const result = await createAiSdkProvider(() => model).generate(request);
    expect(result).toEqual({
      ok: false,
      failure: "transient",
      usage: { inputTokens: 0, outputTokens: 0 },
    });
  });

  it("asks for low reasoning effort and no SDK retries", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: () =>
        Promise.resolve({
          content: [{ type: "text", text: '{"summary":"x"}' }],
          finishReason: { unified: "stop", raw: undefined },
          usage,
          warnings: [],
        }),
    });
    await createAiSdkProvider(() => model).generate(request);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(model.doGenerateCalls[0]).toMatchObject({ maxOutputTokens: 400, reasoning: "low" });
  });
});
