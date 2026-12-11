/**
 * Mailer port: the only way domain code sends email (password reset, deletion
 * confirmation). A type, an adapter here, and a fake under `testing/`.
 *
 * There is no email service yet: Resend is connected with ticket 03. Until
 * then `logOnlyMailer` sends nothing and logs only the kind of message, never
 * the address or the text (logs hold no user content).
 */
import { log } from "./log";

export type MailKind = "account_deletion_scheduled";

export type Mail = { kind: MailKind; to: string; subject: string; text: string };

export type Mailer = {
  send(mail: Mail): Promise<void>;
};

export const logOnlyMailer: Mailer = {
  send(mail) {
    log.warn("mail.not_sent", { kind: mail.kind, reason: "no_email_service" });
    return Promise.resolve();
  },
};
