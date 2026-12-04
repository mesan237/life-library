import type { ModelProvider, ModelRequest } from "../ai";

type Scripted = { output: unknown } | { failure: "transient" | "invalid_output" | "refused" };

export type FakeModel = ModelProvider & {
  /** Queues the next responses, in order. */
  script(...responses: Scripted[]): void;
  /** Every request the fake received, oldest first. */
  requests: ModelRequest[];
};

/**
 * A scripted model provider for tests. Each call takes the next scripted
 * response; a call with nothing scripted fails the test.
 */
export function createFakeModel(): FakeModel {
  const queue: Scripted[] = [];
  const requests: ModelRequest[] = [];
  return {
    requests,
    script(...responses) {
      queue.push(...responses);
    },
    generate(request) {
      requests.push(request);
      const next = queue.shift();
      if (!next) throw new Error(`fake model: no response scripted for task ${request.task}`);
      const usage = { inputTokens: 100, outputTokens: 20 };
      return Promise.resolve(
        "output" in next
          ? { ok: true, output: next.output, usage }
          : { ok: false, failure: next.failure, usage }
      );
    },
  };
}
