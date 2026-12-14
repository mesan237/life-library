import type { ProcessingQueue } from "../processing";

export type FakeQueue = ProcessingQueue & {
  /** Jobs sent so far, oldest first. */
  /** `stepId` holds an Evaluation id when `kind` is "evaluation". */
  sent: Array<{
    stepId: string;
    delaySeconds: number;
    kind?: "evaluation" | "extraction" | "risk_check" | "suggestions" | "embedding" | "question";
  }>;
  /** Removes and returns the jobs sent so far. */
  take(): FakeQueue["sent"];
};

/** Records "run step" jobs instead of queuing them; tests run the steps themselves. */
export function createFakeQueue(): FakeQueue {
  const sent: FakeQueue["sent"] = [];
  return {
    sent,
    send(id, options) {
      sent.push({
        stepId: id,
        delaySeconds: options?.delaySeconds ?? 0,
        ...(options?.kind === "evaluation" ||
        options?.kind === "extraction" ||
        options?.kind === "risk_check" ||
        options?.kind === "suggestions" ||
        options?.kind === "embedding" ||
        options?.kind === "question"
          ? { kind: options.kind }
          : {}),
      });
      return Promise.resolve();
    },
    take() {
      return sent.splice(0, sent.length);
    },
  };
}
