// Practice module: a Habit's dated schedule versions (M2 spec decision 4).
// A change applies from the day it is made, so past days keep the schedule they had.
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Database } from "../db";
import { practiceSchedules } from "../db/schema";

export type ScheduleVersion = { weekdays: number[]; validFrom: string };

/**
 * The weekdays in force on a local date: the latest version valid from that date
 * or before, or the earliest version for an earlier date. `versions` is sorted
 * by `validFrom`, oldest first.
 */
export function weekdaysOn(versions: readonly ScheduleVersion[], date: string): number[] | null {
  const inForce = versions.filter((version) => version.validFrom <= date).at(-1);
  return (inForce ?? versions[0])?.weekdays ?? null;
}

/** Each of the given Practices' schedule versions, oldest first. */
export async function scheduleVersions(
  db: Database,
  userId: string,
  practiceIds: readonly string[]
): Promise<Map<string, ScheduleVersion[]>> {
  const byPractice = new Map<string, ScheduleVersion[]>();
  if (practiceIds.length === 0) return byPractice;
  const rows = await db
    .select({
      practiceId: practiceSchedules.practiceId,
      weekdays: practiceSchedules.weekdays,
      validFrom: practiceSchedules.validFrom,
    })
    .from(practiceSchedules)
    .where(
      and(
        eq(practiceSchedules.userId, userId),
        inArray(practiceSchedules.practiceId, [...practiceIds])
      )
    )
    .orderBy(asc(practiceSchedules.practiceId), asc(practiceSchedules.validFrom));
  for (const { practiceId, ...version } of rows) {
    byPractice.set(practiceId, [...(byPractice.get(practiceId) ?? []), version]);
  }
  return byPractice;
}

/** Sorted, distinct ISO weekdays (1–7) from what the user chose; empty when none is valid. */
export function tidyWeekdays(weekdays: readonly number[]): number[] {
  return [...new Set(weekdays)]
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7)
    .sort((a, b) => a - b);
}
