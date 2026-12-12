// Practice module: the Today screen's content (M2 ticket 04; M2 spec, "Today";
// UX spec §7.1). Re-exported from ./index.
import { and, asc, desc, eq } from "drizzle-orm";
import { getPracticeSettings } from "../account";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { completions, experiments, practices, routines } from "../db/schema";
import { addDays, daysBetween, isoWeekday, localDate } from "../local-date";
import { adoptionStart, COMPLETION_DAYS } from "./completion";
import { scheduleVersions, weekdaysOn } from "./schedule";

export type TodayHabit = {
  id: string;
  title: string;
  done: boolean;
  /** The Routine it is shown under; null for "Other Habits". */
  routine: { id: string; name: string } | null;
  /** For a Habit in an Experiment: "Day `day` of `length`". */
  experiment: { day: number; length: number } | null;
};

export type TodayView = {
  /** The local date shown. */
  date: string;
  /** 0 for today, 1 for yesterday, 2 for two days ago. */
  daysAgo: number;
  /** Experiments that have reached their end date and wait for review. */
  reviewsDue: Array<{ practiceId: string; title: string; endDate: string }>;
  /**
   * Habits in an Experiment or Established and scheduled that day: each Routine's
   * in order, Routines in order, then the others, oldest first.
   */
  habits: TodayHabit[];
  /** Open Actions, and those marked done that day so they can be undone. */
  actions: Array<{ id: string; title: string; done: boolean }>;
  /** Practices waiting in the Adoption Queue. */
  queueSize: number;
  /** False when the user has no Practice at all. */
  hasPractices: boolean;
};

/**
 * What the user has to do on local today, or on one of the two previous days
 * (`daysAgo` 0, 1 or 2; anything else is read as today).
 */
export async function todayView(
  { db, clock }: { db: Database; clock: Clock },
  userId: string,
  daysAgo: number
): Promise<TodayView> {
  const back = Number.isInteger(daysAgo) && daysAgo > 0 && daysAgo < COMPLETION_DAYS ? daysAgo : 0;
  const settings = await getPracticeSettings(db, userId);
  const today = localDate(clock.now(), settings?.timeZone ?? null);
  const date = addDays(today, -back);

  const [all, experimentRows, doneRows, routineRows] = await Promise.all([
    db
      .select({
        id: practices.id,
        kind: practices.kind,
        state: practices.state,
        title: practices.title,
        routineId: practices.routineId,
        routinePosition: practices.routinePosition,
      })
      .from(practices)
      .where(eq(practices.userId, userId))
      .orderBy(asc(practices.createdAt), asc(practices.id)),
    db
      .select({
        practiceId: experiments.practiceId,
        startDate: experiments.startDate,
        endDate: experiments.endDate,
        outcome: experiments.outcome,
        reviewedAt: experiments.reviewedAt,
        waitingForRiskCheck: experiments.waitingForRiskCheck,
      })
      .from(experiments)
      .where(eq(experiments.userId, userId))
      .orderBy(desc(experiments.startDate), desc(experiments.createdAt)),
    db
      .select({ practiceId: completions.practiceId })
      .from(completions)
      .where(and(eq(completions.userId, userId), eq(completions.localDate, date))),
    db
      .select({ id: routines.id, name: routines.name })
      .from(routines)
      .where(eq(routines.userId, userId))
      .orderBy(asc(routines.position), asc(routines.createdAt), asc(routines.id)),
  ]);
  const routineOrder = new Map(routineRows.map((routine, index) => [routine.id, index]));
  const routineOf = new Map(routineRows.map((routine) => [routine.id, routine]));
  const doneThatDay = new Set(doneRows.map((row) => row.practiceId));
  const titles = new Map(all.map((practice) => [practice.id, practice.title]));

  // Each Habit's Experiments, newest first; its current Adoption's start; its
  // unreviewed Experiment; and those waiting for a new title's risk check.
  const history = new Map<string, typeof experimentRows>();
  for (const experiment of experimentRows)
    history.set(experiment.practiceId, [...(history.get(experiment.practiceId) ?? []), experiment]);
  const since = new Map<string, string | null>();
  const open = new Map<string, { startDate: string; endDate: string }>();
  const waiting = new Set<string>();
  for (const [practiceId, list] of history) {
    since.set(practiceId, adoptionStart(list));
    const unreviewed = list.find((experiment) => !experiment.reviewedAt);
    if (unreviewed?.waitingForRiskCheck) waiting.add(practiceId);
    else if (unreviewed) open.set(practiceId, unreviewed);
  }

  // Routines in order, each Routine's Habits in order, then the ungrouped ones;
  // the stable sort keeps the oldest first among equals.
  const rank = (practice: (typeof all)[number]) =>
    practice.routineId === null
      ? [routineRows.length, 0]
      : [routineOrder.get(practice.routineId) ?? routineRows.length, practice.routinePosition ?? 0];
  const adopted = all
    .filter(
      (practice) =>
        practice.kind === "habit" &&
        (practice.state === "experimenting" || practice.state === "established")
    )
    .sort((a, b) => {
      const [ra = 0, pa = 0] = rank(a);
      const [rb = 0, pb = 0] = rank(b);
      return ra - rb || pa - pb;
    });
  const versions = await scheduleVersions(
    db,
    userId,
    adopted.map((practice) => practice.id)
  );
  const weekday = isoWeekday(date);
  const habits = adopted
    .filter((practice) => {
      const start = since.get(practice.id);
      return (
        !waiting.has(practice.id) &&
        start !== undefined &&
        start !== null &&
        start <= date &&
        (weekdaysOn(versions.get(practice.id) ?? [], date)?.includes(weekday) ?? false)
      );
    })
    .map((practice): TodayHabit => {
      const experiment = practice.state === "experimenting" ? open.get(practice.id) : undefined;
      const length = experiment ? daysBetween(experiment.startDate, experiment.endDate) + 1 : 0;
      return {
        id: practice.id,
        title: practice.title,
        done: doneThatDay.has(practice.id),
        routine: practice.routineId ? (routineOf.get(practice.routineId) ?? null) : null,
        experiment: experiment
          ? { day: Math.min(daysBetween(experiment.startDate, date) + 1, length), length }
          : null,
      };
    });

  return {
    date,
    daysAgo: back,
    reviewsDue: [...open.entries()]
      .filter(([, experiment]) => experiment.endDate <= today)
      .sort(([, a], [, b]) => a.endDate.localeCompare(b.endDate))
      .map(([practiceId, experiment]) => ({
        practiceId,
        title: titles.get(practiceId) ?? "",
        endDate: experiment.endDate,
      })),
    habits,
    actions: all
      .filter(
        (practice) =>
          practice.state === "open" || (practice.state === "done" && doneThatDay.has(practice.id))
      )
      .map((practice) => ({
        id: practice.id,
        title: practice.title,
        done: practice.state === "done",
      })),
    queueSize: all.filter((practice) => practice.state === "queued").length,
    hasPractices: all.length > 0,
  };
}

/** How many Habits scheduled on the user's local today aren't done yet (for the reminder). */
export async function habitsLeftToday(
  deps: { db: Database; clock: Clock },
  userId: string
): Promise<number> {
  return (await todayView(deps, userId, 0)).habits.filter((habit) => !habit.done).length;
}
