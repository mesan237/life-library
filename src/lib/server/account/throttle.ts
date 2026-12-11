// Throttling for sign-in and password reset (ticket 03, M1 spec "Rate limits").
// Better Auth's own rate limiter only covers requests to its HTTP endpoints; the
// app's forms call it from the server, so the forms are throttled here.
import { createHash, randomUUID } from "node:crypto";
import { and, count, eq, gt, inArray, lt } from "drizzle-orm";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { authAttempts } from "../db/schema";

export type ThrottledAction = "sign_in" | "password_reset";

const MINUTE = 60 * 1000;

/** Most attempts per email address and per IP address within the window. */
export const THROTTLE_RULES: Record<
  ThrottledAction,
  { windowMs: number; perEmail: number; perIp: number }
> = {
  // Failed sign-ins only.
  sign_in: { windowMs: 15 * MINUTE, perEmail: 5, perIp: 20 },
  // Every reset request, whether or not the email has an account.
  password_reset: { windowMs: 60 * MINUTE, perEmail: 3, perIp: 10 },
};

/** Who is attempting: the email typed, and the client's IP address when known. */
export type Attempter = { email: string; ip: string | null };

function hash(kind: "email" | "ip", value: string): string {
  return `${kind}:${createHash("sha256").update(value).digest("hex")}`;
}

function keysOf({ email, ip }: Attempter) {
  return {
    email: hash("email", email.trim().toLowerCase()),
    ip: ip ? hash("ip", ip) : null,
  };
}

/** True when this email or IP address has used up its attempts for the window. */
export async function isThrottled(
  db: Database,
  clock: Clock,
  action: ThrottledAction,
  attempter: Attempter
): Promise<boolean> {
  const rule = THROTTLE_RULES[action];
  const keys = keysOf(attempter);
  const since = new Date(clock.now().getTime() - rule.windowMs);
  const rows = await db
    .select({ key: authAttempts.key, attempts: count() })
    .from(authAttempts)
    .where(
      and(
        eq(authAttempts.action, action),
        inArray(authAttempts.key, keys.ip ? [keys.email, keys.ip] : [keys.email]),
        gt(authAttempts.attemptedAt, since)
      )
    )
    .groupBy(authAttempts.key);
  return rows.some(({ key, attempts }) =>
    key === keys.email ? attempts >= rule.perEmail : attempts >= rule.perIp
  );
}

export async function recordAttempt(
  db: Database,
  clock: Clock,
  action: ThrottledAction,
  attempter: Attempter
): Promise<void> {
  const keys = keysOf(attempter);
  const attemptedAt = clock.now();
  await db
    .insert(authAttempts)
    .values(
      [keys.email, keys.ip]
        .filter((key) => key !== null)
        .map((key) => ({ id: randomUUID(), action, key, attemptedAt }))
    );
}

/** Deletes attempts older than a day; run by the worker's sweep. */
export async function pruneAuthAttempts({
  db,
  clock,
}: {
  db: Database;
  clock: Clock;
}): Promise<void> {
  const cutoff = new Date(clock.now().getTime() - 24 * 60 * MINUTE);
  await db.delete(authAttempts).where(lt(authAttempts.attemptedAt, cutoff));
}
