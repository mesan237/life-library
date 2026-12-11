// Account deletion (ticket 22, stories 73–75, P30). The user asks; the account
// is signed out everywhere and purged 14 days later unless they sign in and
// cancel. The purge deletes the user row, and the database deletes everything
// they own with it (every user-owned table cascades from users). AI usage rows
// stay without a user, so the month's global spending stays right.
import { and, eq, isNull, lte } from "drizzle-orm";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { accountDeletions, sessions, users, verifications } from "../db/schema";
import { log } from "../log";
import type { Mailer } from "../mailer";

export const DELETION_GRACE_DAYS = 14;
const DAY_MS = 24 * 60 * 60_000;

export type DeletionDependencies = { db: Database; clock: Clock; mailer: Mailer };

/** The date the account will be purged, or null when no deletion is scheduled. */
export async function getDeletionSchedule(db: Database, userId: string): Promise<Date | null> {
  const [row] = await db
    .select({ scheduledFor: accountDeletions.scheduledFor })
    .from(accountDeletions)
    .where(and(eq(accountDeletions.userId, userId), isNull(accountDeletions.cancelledAt)));
  return row?.scheduledFor ?? null;
}

/** Long English date in UTC, as in "25 December 2026". */
export function formatDeletionDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(date);
}

/**
 * Schedules the purge 14 days from now, ends every session of the account and
 * emails a confirmation. Returns the purge date, or null if the user does not exist.
 */
export async function scheduleDeletion(
  { db, clock, mailer }: DeletionDependencies,
  userId: string
): Promise<Date | null> {
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (!user) return null;
  const now = clock.now();
  const scheduledFor = new Date(now.getTime() + DELETION_GRACE_DAYS * DAY_MS);

  await db.transaction(async (tx) => {
    await tx
      .insert(accountDeletions)
      .values({ userId, requestedAt: now, scheduledFor })
      .onConflictDoUpdate({
        target: accountDeletions.userId,
        set: { requestedAt: now, scheduledFor, cancelledAt: null },
      });
    await tx.delete(sessions).where(eq(sessions.userId, userId));
  });
  log.info("account.deletion_scheduled");

  const date = formatDeletionDate(scheduledFor);
  await mailer.send({
    kind: "account_deletion_scheduled",
    to: user.email,
    subject: "Your Life Library account will be deleted",
    text: [
      `You asked us to delete your Life Library account. It will be deleted on ${date}, with everything in it.`,
      "",
      "Changed your mind? Sign in before then and choose Cancel deletion.",
      "",
      "If you didn't ask for this, sign in, cancel the deletion and change your password.",
    ].join("\n"),
  });
  return scheduledFor;
}

/** Cancels a scheduled deletion. Returns false when none was scheduled. */
export async function cancelDeletion(
  { db, clock }: Pick<DeletionDependencies, "db" | "clock">,
  userId: string
): Promise<boolean> {
  const cancelled = await db
    .update(accountDeletions)
    .set({ cancelledAt: clock.now() })
    .where(and(eq(accountDeletions.userId, userId), isNull(accountDeletions.cancelledAt)))
    .returning({ userId: accountDeletions.userId });
  if (cancelled.length > 0) log.info("account.deletion_cancelled");
  return cancelled.length > 0;
}

/** Permanently deletes every account whose grace period is over. Returns how many. */
export async function purgeDueAccounts({
  db,
  clock,
}: Pick<DeletionDependencies, "db" | "clock">): Promise<number> {
  const due = await db
    .select({ userId: accountDeletions.userId })
    .from(accountDeletions)
    .where(
      and(isNull(accountDeletions.cancelledAt), lte(accountDeletions.scheduledFor, clock.now()))
    );
  let purged = 0;
  for (const { userId } of due) {
    // One account at a time: a failure leaves the others to the next run.
    try {
      await db.transaction(async (tx) => {
        // Password reset tokens name the user only in `value` (Better Auth's model).
        await tx.delete(verifications).where(eq(verifications.value, userId));
        await tx.delete(users).where(eq(users.id, userId));
      });
      purged += 1;
    } catch (error) {
      log.error("account.purge_failed", {
        category: error instanceof Error ? error.name : "unknown",
      });
    }
  }
  if (purged > 0) log.info("account.purged", { count: purged });
  return purged;
}
