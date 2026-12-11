/**
 * Mailer port: the only way domain code sends email (password reset, deletion
 * confirmation). A type, adapters here, and a fake under `testing/`.
 *
 * Email is best effort: an adapter never throws, so a failed send can't undo
 * what was done (a scheduled deletion) or reveal anything (a reset request).
 * Logs carry the kind of message and the outcome, never the address or text.
 */
import { log } from "./log";

export type MailKind = "account_deletion_scheduled" | "password_reset";

export type Mail = { kind: MailKind; to: string; subject: string; text: string };

export type Mailer = {
  send(mail: Mail): Promise<void>;
};

/** Local development without an email service: sends nothing. */
export const logOnlyMailer: Mailer = {
  send(mail) {
    log.warn("mail.not_sent", { kind: mail.kind, reason: "no_email_service" });
    return Promise.resolve();
  },
};

export type ResendOptions = {
  apiKey: string;
  /** Sender, on a domain verified in Resend, e.g. "Life Library <hello@example.com>". */
  from: string;
  fetch?: typeof fetch;
};

const RESEND_URL = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 10_000;

/** Sends plain-text email through Resend's HTTP API. */
export function createResendMailer({
  apiKey,
  from,
  fetch: fetchFn = fetch,
}: ResendOptions): Mailer {
  return {
    async send(mail) {
      try {
        const response = await fetchFn(RESEND_URL, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text }),
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
        if (response.ok) {
          log.info("mail.sent", { kind: mail.kind });
        } else {
          log.error("mail.send_failed", { kind: mail.kind, status: response.status });
        }
      } catch (error) {
        log.error("mail.send_failed", {
          kind: mail.kind,
          category: error instanceof Error ? error.name : "unknown",
        });
      }
    },
  };
}
