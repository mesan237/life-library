// Account module: settings for Practices (M2 ticket 03): the user's time zone and
// their limit on Habits in an Experiment (P33–P35, P50). Re-exported from ./index.
import { eq, and, isNull } from "drizzle-orm";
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
};

const columns = {
  timeZone: users.timeZone,
  timeZoneChosen: users.timeZoneChosen,
  experimentLimit: users.experimentLimit,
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

export type PracticeSettingsFailure = "time_zone_invalid" | "limit_invalid";

/**
 * Saves the time zone and limit the user chose. Lowering the limit ends no
 * Experiment (P50): it only refuses new Adoptions until fewer are running.
 */
export async function updatePracticeSettings(
  db: Database,
  userId: string,
  input: { timeZone: string; experimentLimit: number }
): Promise<{ ok: true } | { ok: false; reason: PracticeSettingsFailure | "not_found" }> {
  if (!isTimeZone(input.timeZone)) return { ok: false, reason: "time_zone_invalid" };
  const limit = input.experimentLimit;
  if (!Number.isInteger(limit) || limit < EXPERIMENT_LIMIT.min || limit > EXPERIMENT_LIMIT.max)
    return { ok: false, reason: "limit_invalid" };
  const updated = await db
    .update(users)
    .set({
      timeZone: input.timeZone,
      timeZoneChosen: true,
      experimentLimit: limit,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return updated.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}
