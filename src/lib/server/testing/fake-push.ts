import type { PushResult, PushSender, PushTarget } from "../notifications";

export type FakePush = PushSender & {
  /** Messages sent so far, oldest first. */
  sent: Array<{ endpoint: string; payload: string }>;
  /** What to answer per endpoint; "sent" when not scripted. */
  answers: Map<string, PushResult>;
};

/** Records reminders instead of sending them; can be scripted to answer "gone" or fail. */
export function createFakePush(): FakePush {
  const sent: FakePush["sent"] = [];
  const answers = new Map<string, PushResult>();
  return {
    sent,
    answers,
    send(target: PushTarget, payload: string) {
      sent.push({ endpoint: target.endpoint, payload });
      return Promise.resolve(answers.get(target.endpoint) ?? { status: "sent" });
    },
  };
}
