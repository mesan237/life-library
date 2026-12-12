// Practice module: Completions and schedule changes (M2 ticket 04; P36, P46;
// M2 spec, "Completions"). Re-exported from ./index.
import { randomUUID } from "node:crypto";
import { and, desc, eq, gte } from "drizzle-orm";
import { getPracticeSettings } from "../account";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { completions, experiments, practiceSchedules, practices } from "../db/schema";
import { addDays, daysBetween, isoWeekday, localDate } from "../local-date";
import { scheduleVersions, tidyWeekdays, weekdaysOn } from "./schedule";

type Dependencies = { db: Database; clock: Clock };

/** A Habit can be marked for local today and the two previous days (P36). */
export const COMPLETION_DAYS = 3;

export type CompletionFailure =
  /** Not one of the user's Practices. */
  | "not_found"
  /** A Habit operation on an Action, or the other way round. */
  | "wrong_kind"
  /** Queued, or an inactive Habit: nothing is recorded for it. */
  | "not_adopted"
  /** Not local today or one of the two previous days, or not a date. */
  | "outside_window"
  /** Before the Habit's current adoption started. */
  | "before_start"
  /** The Habit's schedule, as it stood that day, didn't include it. */
  | "not_scheduled";

/** The user's local today, in their time zone (UTC until it is known). */
export async function localToday({ db, clock }: Dependencies, userId: string): Promise<string> {
  const settings = await getPracticeSettings(db, userId);
  return localDate(clock.now(), settings?.timeZone ?? null);
}

/** A real calendar date written YYYY-MM-DD. */
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;

/** The start of the Habit's latest Experiment: the day it was last adopted. */
export async function adoptedSince(
  db: Database,
  userId: string,
  practiceId: string
): Promise<string | null> {
  const [latest] = await db
    .select({ startDate: experiments.startDate })
    .from(experiments)
    .where(and(eq(experiments.userId, userId), eq(experiments.practiceId, practiceId)))
    .orderBy(desc(experiments.startDate))
    .limit(1);
  return latest?.startDate ?? null;
}

/**
 * Marks one of the user's Habits done, or not done, on a local date (YYYY-MM-DD):
 * local today or one of the two previous days, on a day its schedule included
 * then, while it is in an Experiment or Established. Marking twice keeps one
 * Completion; unmarking a day without one changes nothing.
 */
export async function setHabitDone(
  deps: Dependencies,
  userId: string,
  practiceId: string,
  date: string,
  done: boolean
): Promise<{ ok: true } | { ok: false; reason: CompletionFailure }> {
  const today = await localToday(deps, userId);
  return deps.db.transaction(async (tx) => {
    // Locked, so a review or a delete can't happen halfway through.
    const [practice] = await tx
      .select({ kind: practices.kind, state: practices.state })
      .from(practices)
      .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)))
      .for("update");
    if (!practice) return { ok: false, reason: "not_found" };
    if (practice.kind !== "habit") return { ok: false, reason: "wrong_kind" };
    if (practice.state !== "experimenting" && practice.state !== "established")
      return { ok: false, reason: "not_adopted" };
    if (!isDate(date)) return { ok: false, reason: "outside_window" };
    const daysAgo = daysBetween(date, today);
    if (daysAgo < 0 || daysAgo >= COMPLETION_DAYS) return { ok: false, reason: "outside_window" };
    const since = await adoptedSince(tx, userId, practiceId);
    if (!since || date < since) return { ok: false, reason: "before_start" };
    const versions = (await scheduleVersions(tx, userId, [practiceId])).get(practiceId) ?? [];
    if (!weekdaysOn(versions, date)?.includes(isoWeekday(date)))
      return { ok: false, reason: "not_scheduled" };

    if (done)
      await tx
        .insert(completions)
        .values({
          id: randomUUID(),
          userId,
          practiceId,
          localDate: date,
          createdAt: deps.clock.now(),
        })
        .onConflictDoNothing();
    else
      await tx
        .delete(completions)
        .where(
          and(
            eq(completions.userId, userId),
            eq(completions.practiceId, practiceId),
            eq(completions.localDate, date)
          )
        );
    return { ok: true };
  });
}

/**
 * Marks one of the user's adopted Actions done, recording its Completion on
 * local today, or reopens it, removing it. Asking for the state it is already
 * in changes nothing.
 */
export async function setActionDone(
  deps: Dependencies,
  userId: string,
  practiceId: string,
  done: boolean
): Promise<{ ok: true } | { ok: false; reason: CompletionFailure }> {
  const today = await localToday(deps, userId);
  return deps.db.transaction(async (tx) => {
    const [practice] = await tx
      .select({ kind: practices.kind, state: practices.state })
      .from(practices)
      .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)))
      .for("update");
    if (!practice) return { ok: false, reason: "not_found" };
    if (practice.kind !== "action") return { ok: false, reason: "wrong_kind" };
    if (practice.state !== "open" && practice.state !== "done")
      return { ok: false, reason: "not_adopted" };
    if ((practice.state === "done") === done) return { ok: true };

    const now = deps.clock.now();
    await tx
      .update(practices)
      .set({ state: done ? "done" : "open", updatedAt: now })
      .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)));
    if (done)
      await tx
        .insert(completions)
        .values({ id: randomUUID(), userId, practiceId, localDate: today, createdAt: now });
    else
      await tx
        .delete(completions)
        .where(and(eq(completions.userId, userId), eq(completions.practiceId, practiceId)));
    return { ok: true };
  });
}

/**
 * Changes the schedule of one of the user's adopted Habits (in an Experiment or
 * Established) from local today on (P46, spec decision 4). Earlier days keep the
 * schedule they had, so their Completions and counts don't move.
 */
export async function changeSchedule(
  deps: Dependencies,
  userId: string,
  practiceId: string,
  weekdays: readonly number[]
): Promise<
  | { ok: true }
  | { ok: false; reason: "not_found" | "wrong_kind" | "not_adopted" | "schedule_empty" }
> {
  const days = tidyWeekdays(weekdays);
  if (days.length === 0) return { ok: false, reason: "schedule_empty" };
  const today = await localToday(deps, userId);
  return deps.db.transaction(async (tx) => {
    const [practice] = await tx
      .select({ kind: practices.kind, state: practices.state })
      .from(practices)
      .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)))
      .for("update");
    if (!practice) return { ok: false, reason: "not_found" };
    if (practice.kind !== "habit") return { ok: false, reason: "wrong_kind" };
    if (practice.state !== "experimenting" && practice.state !== "established")
      return { ok: false, reason: "not_adopted" };

    // A version that starts today or later has governed no past day: replace it.
    await tx
      .delete(practiceSchedules)
      .where(
        and(
          eq(practiceSchedules.userId, userId),
          eq(practiceSchedules.practiceId, practiceId),
          gte(practiceSchedules.validFrom, today)
        )
      );
    const earlier = (await scheduleVersions(tx, userId, [practiceId])).get(practiceId) ?? [];
    const unchanged = weekdaysOn(earlier, today)?.join() === days.join();
    if (!unchanged)
      await tx.insert(practiceSchedules).values({
        id: randomUUID(),
        userId,
        practiceId,
        weekdays: days,
        validFrom: today,
        createdAt: deps.clock.now(),
      });
    await tx
      .update(practices)
      .set({ updatedAt: deps.clock.now() })
      .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)));
    return { ok: true };
  });
}
