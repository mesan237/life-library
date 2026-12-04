import type { ProcessingQueue } from "../processing";

export type FakeQueue = ProcessingQueue & {
  /** Jobs sent so far, oldest first. */
  sent: Array<{ stepId: string; delaySeconds: number }>;
  /** Removes and returns the jobs sent so far. */
  take(): Array<{ stepId: string; delaySeconds: number }>;
};

/** Records "run step" jobs instead of queuing them; tests run the steps themselves. */
export function createFakeQueue(): FakeQueue {
  const sent: FakeQueue["sent"] = [];
  return {
    sent,
    send(stepId, options) {
      sent.push({ stepId, delaySeconds: options?.delaySeconds ?? 0 });
      return Promise.resolve();
    },
    take() {
      return sent.splice(0, sent.length);
    },
  };
}
