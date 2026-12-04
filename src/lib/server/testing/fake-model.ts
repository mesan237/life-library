import type { ModelProvider, ModelRequest } from "../ai";

type Scripted = { output: unknown } | { failure: "transient" | "invalid_output" | "refused" };

export type FakeModel = ModelProvider & {
  /** Queues the next responses for one task, in order. */
  script(task: string, ...responses: Scripted[]): void;
  /** Every request the fake received, oldest first. */
  requests: ModelRequest[];
};

/**
 * A scripted model provider for tests. Each call takes the next response
 * scripted for its task; a call with nothing scripted fails the test.
 */
export function createFakeModel(): FakeModel {
  const queues = new Map<string, Scripted[]>();
  const requests: ModelRequest[] = [];
  return {
    requests,
    script(task, ...responses) {
      queues.set(task, [...(queues.get(task) ?? []), ...responses]);
    },
    generate(request) {
      requests.push(request);
      const next = queues.get(request.task)?.shift();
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
