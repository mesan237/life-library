// Account module: settings for Practices (M2 ticket 03): the user's time zone and
// their limit on Habits in an Experiment (P33–P35, P50). Re-exported from ./index.
import { and, eq, isNotNull, isNull, ne, or } from "drizzle-orm";
import type { Database } from "../db";
import { users } from "../db/schema";
import { isTimeZone } from "../local-date";

export const EXPERIMENT_LIMIT = { min: 1, max: 10, default: 3 } as const;

export type PracticeSettings = {
  /** Null until known: local dates then use UTC. */
  timeZone: string | null;
  /** True once the user chose the zone in Settings. */
  timeZoneChosen: boolean;
  experimentLimit: number;
  /** The daily reminder's local time in minutes after midnight, or null when off. */
  reminderTime: number | null;
};

const columns = {
  timeZone: users.timeZone,
  timeZoneChosen: users.timeZoneChosen,
  experimentLimit: users.experimentLimit,
  reminderTime: users.reminderTime,
};

export async function getPracticeSettings(
  db: Database,
  userId: string
): Promise<PracticeSettings | null> {
  const [row] = await db.select(columns).from(users).where(eq(users.id, userId));
  return row ?? null;
}

/**
 * The same, with the user's row locked until the transaction ends, so two
 * Adoptions at once are counted one after the other (M2 spec, "Adoption").
 */
export async function lockPracticeSettings(
  tx: Database,
  userId: string
): Promise<PracticeSettings | null> {
  const [row] = await tx.select(columns).from(users).where(eq(users.id, userId)).for("update");
  return row ?? null;
}

/**
 * Stores the browser's time zone the first time it is seen (spec decision 3).
 * Never replaces a zone already known, chosen or detected. Returns true if stored.
 */
export async function detectTimeZone(
  db: Database,
  userId: string,
  timeZone: string
): Promise<boolean> {
  if (!isTimeZone(timeZone)) return false;
  const updated = await db
    .update(users)
    .set({ timeZone, updatedAt: new Date() })
    .where(and(eq(users.id, userId), isNull(users.timeZone), eq(users.timeZoneChosen, false)))
    .returning({ id: users.id });
  return updated.length > 0;
}

export type PracticeSettingsFailure = "time_zone_invalid" | "limit_invalid" | "reminder_invalid";

/** A reminder time: minutes after midnight in 15-minute steps (P44). */
export const isReminderTime = (value: number) =>
  Number.isInteger(value) && value >= 0 && value <= 1425 && value % 15 === 0;

/**
 * Saves the time zone and limit the user chose. Lowering the limit ends no
 * Experiment (P50): it only refuses new Adoptions until fewer are running.
 */
export async function updatePracticeSettings(
  db: Database,
  userId: string,
  input: {
    timeZone: string;
    experimentLimit: number;
    /** Minutes after midnight, null to turn the reminder off; left out to keep it. */
    reminderTime?: number | null | undefined;
  }
): Promise<{ ok: true } | { ok: false; reason: PracticeSettingsFailure | "not_found" }> {
  if (!isTimeZone(input.timeZone)) return { ok: false, reason: "time_zone_invalid" };
  const limit = input.experimentLimit;
  if (!Number.isInteger(limit) || limit < EXPERIMENT_LIMIT.min || limit > EXPERIMENT_LIMIT.max)
    return { ok: false, reason: "limit_invalid" };
  const { reminderTime } = input;
  if (reminderTime !== undefined && reminderTime !== null && !isReminderTime(reminderTime))
    return { ok: false, reason: "reminder_invalid" };
  const updated = await db
    .update(users)
    .set({
      timeZone: input.timeZone,
      timeZoneChosen: true,
      experimentLimit: limit,
      ...(reminderTime === undefined ? {} : { reminderTime }),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return updated.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}

export type ReminderUser = {
  id: string;
  timeZone: string | null;
  reminderTime: number;
  remindedOn: string | null;
};

/** Every user with a daily reminder time, for the reminder job (M2 spec, "Reminders"). */
export async function usersWithReminders(db: Database): Promise<ReminderUser[]> {
  const rows = await db
    .select({
      id: users.id,
      timeZone: users.timeZone,
      reminderTime: users.reminderTime,
      remindedOn: users.remindedOn,
    })
    .from(users)
    .where(isNotNull(users.reminderTime));
  return rows.flatMap((row) =>
    row.reminderTime === null ? [] : [{ ...row, reminderTime: row.reminderTime }]
  );
}

/**
 * Records that the user's reminder for local date `date` is being handled.
 * True for the one caller that recorded it; false when it already was (by
 * another run) or the reminder was turned off meanwhile.
 */
export async function claimReminder(db: Database, userId: string, date: string): Promise<boolean> {
  const claimed = await db
    .update(users)
    .set({ remindedOn: date })
    .where(
      and(
        eq(users.id, userId),
        isNotNull(users.reminderTime),
        or(isNull(users.remindedOn), ne(users.remindedOn, date))
      )
    )
    .returning({ id: users.id });
  return claimed.length > 0;
}
