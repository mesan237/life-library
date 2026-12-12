// Production Push sender: the web-push library with VAPID keys from the environment.
import { sendNotification, WebPushError } from "web-push";
import { REMINDER_TTL_SECONDS, type PushSender } from "./index";

export type PushConfig = { publicKey: string; privateKey: string; subject: string };

/** VAPID settings from the environment; null (reminders off) unless all three are set. */
export function parsePushConfig(env: {
  publicKey?: string | undefined;
  privateKey?: string | undefined;
  subject?: string | undefined;
}): PushConfig | null {
  const { publicKey, privateKey, subject } = env;
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

export function createWebPushSender(config: PushConfig): PushSender {
  return {
    async send(target, payload) {
      try {
        await sendNotification(
          { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
          payload,
          { vapidDetails: config, TTL: REMINDER_TTL_SECONDS, urgency: "normal", timeout: 10_000 }
        );
        return { status: "sent" };
      } catch (error) {
        if (error instanceof WebPushError) {
          if (error.statusCode === 404 || error.statusCode === 410) return { status: "gone" };
          return { status: "failed", category: `http_${String(error.statusCode)}` };
        }
        return { status: "failed", category: error instanceof Error ? error.name : "unknown" };
      }
    },
  };
}
