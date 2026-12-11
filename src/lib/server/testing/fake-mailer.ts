import type { Mail, Mailer } from "../mailer";

export type FakeMailer = Mailer & {
  /** Messages sent so far, oldest first. */
  sent: Mail[];
};

/** Keeps sent messages for tests to read instead of sending them. */
export function createFakeMailer(): FakeMailer {
  const sent: Mail[] = [];
  return {
    sent,
    send(mail) {
      sent.push(mail);
      return Promise.resolve();
    },
  };
}
