// Practice module: Experiment progress and review, stopping an Established
// Habit, and putting an inactive one back in the queue (M2 ticket 05; P37,
// P46–P48; M2 spec, "Experiments"). Re-exported from ./index.
import { randomUUID } from "node:crypto";
import { and, between, eq, isNull } from "drizzle-orm";
import { getPracticeSettings } from "../account";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { completions, experiments, practices } from "../db/schema";
import { addDays, daysBetween, isoWeekday, localDate } from "../local-date";
import { EXPERIMENT_DAYS } from "./adoption";
import { adoptionStart, experimentsOf, scheduleFrom } from "./completion";
import { checkPracticeInput, lengthOf, type PracticeFailure } from "./input";
import { freshRiskCheck, type RiskCheckQueue } from "./risk";
import { scheduleVersions, weekdaysOn, type ScheduleVersion } from "./schedule";

type Dependencies = { db: Database; clock: Clock };

export const REVIEW_NOTE_LENGTH = 1_000;

/** How far back the record of an Established Habit looks (UX spec §7.4). */
export const RECENT_SCHEDULED_DAYS = 30;

const unreviewed = (userId: string, practiceId: string) =>
  and(
    eq(experiments.userId, userId),
    eq(experiments.practiceId, practiceId),
    isNull(experiments.reviewedAt)
  );

/** The scheduled days from `from` to `to`, both included, oldest first. */
function scheduledDays(versions: readonly ScheduleVersion[], from: string, to: string): string[] {
  const days: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1))
    if (weekdaysOn(versions, date)?.includes(isoWeekday(date))) days.push(date);
  return days;
}

async function doneDates(
  db: Database,
  userId: string,
  practiceId: string,
  from: string,
  to: string
): Promise<Set<string>> {
  const rows = await db
    .select({ localDate: completions.localDate })
    .from(completions)
    .where(
      and(
        eq(completions.userId, userId),
        eq(completions.practiceId, practiceId),
        between(completions.localDate, from, to)
      )
    );
  return new Set(rows.map((row) => row.localDate));
}

export type ExperimentProgress = {
  startDate: string;
  endDate: string;
  /** Its length in days. */
  length: number;
  /** "Day `day` of `length`": today's place in it, capped at its length. */
  day: number;
  /** Scheduled days from its start to the earlier of today and its end. */
  scheduledDays: number;
  /** Of those, the days with a Completion. */
  doneDays: number;
  /** Today is its end date or later: it waits for review (spec decision 6). */
  reviewDue: boolean;
  /** Adjusted with a new title whose risk check hasn't ended: not started yet. */
  waitingForRiskCheck: boolean;
};

/** The progress of the Habit's unreviewed Experiment, or null when it has none. */
export async function experimentProgress(
  { db, clock }: Dependencies,
  userId: string,
  practiceId: string
): Promise<ExperimentProgress | null> {
  const [experiment] = await db
    .select({
      startDate: experiments.startDate,
      endDate: experiments.endDate,
      waitingForRiskCheck: experiments.waitingForRiskCheck,
    })
    .from(experiments)
    .where(unreviewed(userId, practiceId));
  if (!experiment) return null;
  const settings = await getPracticeSettings(db, userId);
  const today = localDate(clock.now(), settings?.timeZone ?? null);
  const { startDate, endDate, waitingForRiskCheck } = experiment;
  const length = daysBetween(startDate, endDate) + 1;
  if (waitingForRiskCheck || today < startDate)
    return {
      startDate,
      endDate,
      length,
      day: 0,
      scheduledDays: 0,
      doneDays: 0,
      reviewDue: false,
      waitingForRiskCheck,
    };
  const last = today < endDate ? today : endDate;
  const versions = (await scheduleVersions(db, userId, [practiceId])).get(practiceId) ?? [];
  const days = scheduledDays(versions, startDate, last);
  const done = await doneDates(db, userId, practiceId, startDate, last);
  return {
    startDate,
    endDate,
    length,
    day: Math.min(daysBetween(startDate, today) + 1, length),
    scheduledDays: days.length,
    doneDays: days.filter((date) => done.has(date)).length,
    reviewDue: today >= endDate,
    waitingForRiskCheck: false,
  };
}

/**
 * An Established Habit's record: on how many of its last 30 scheduled days
 * (fewer when it was adopted more recently) it was done, today included.
 */
export async function recentRecord(
  { db, clock }: Dependencies,
  userId: string,
  practiceId: string
): Promise<{ scheduledDays: number; doneDays: number } | null> {
  const since = adoptionStart(await experimentsOf(db, userId, practiceId));
  if (!since) return null;
  const settings = await getPracticeSettings(db, userId);
  const today = localDate(clock.now(), settings?.timeZone ?? null);
  if (today < since) return { scheduledDays: 0, doneDays: 0 };
  const versions = (await scheduleVersions(db, userId, [practiceId])).get(practiceId) ?? [];
  const days = scheduledDays(versions, since, today).slice(-RECENT_SCHEDULED_DAYS);
  const first = days[0];
  if (!first) return { scheduledDays: 0, doneDays: 0 };
  const done = await doneDates(db, userId, practiceId, first, today);
  return { scheduledDays: days.length, doneDays: days.filter((date) => done.has(date)).length };
}

export type ReviewOutcome = "integrated" | "adjusted" | "dropped";

export type ReviewInput = {
  outcome: string;
  /** "What did you notice?", optional. */
  note?: string | undefined;
  /** For "adjusted": the title, the schedule and the new Experiment's length. */
  title?: string | undefined;
  weekdays?: readonly number[] | undefined;
  experimentDays?: number | undefined;
};

export type ReviewFailure =
  | "not_found"
  /** It has no unreviewed Experiment that has started. */
  | "not_in_experiment"
  | "outcome_invalid"
  | "note_too_long"
  | "invalid_length"
  | Exclude<PracticeFailure, "kind_invalid" | "why_too_long">;

const isOutcome = (value: string): value is ReviewOutcome =>
  value === "integrated" || value === "adjusted" || value === "dropped";

/**
 * Reviews the Habit's Experiment, on or after its end date or earlier ("Review
 * now", P47; the end date stays as planned and the review time is recorded):
 * - integrated: the Habit becomes Established;
 * - dropped: it becomes inactive;
 * - adjusted: the schedule changes from today, and a new Experiment replaces
 *   this one without the limit being checked again (spec decision 5). With a
 *   new title, the risk check runs again and the new Experiment waits for it:
 *   it starts once the check has ended and the Practice isn't High.
 */
export async function reviewExperiment(
  { db, clock, queue }: Dependencies & { queue?: RiskCheckQueue | undefined },
  userId: string,
  practiceId: string,
  input: ReviewInput
): Promise<
  | { ok: true; outcome: ReviewOutcome; waitingForRiskCheck: boolean }
  | { ok: false; reason: ReviewFailure }
> {
  const outcome = input.outcome.trim();
  if (!isOutcome(outcome)) return { ok: false, reason: "outcome_invalid" };
  const written = input.note?.normalize("NFC").trim() ?? "";
  const note = written === "" ? null : written;
  if (note && lengthOf(note) > REVIEW_NOTE_LENGTH) return { ok: false, reason: "note_too_long" };

  const settings = await getPracticeSettings(db, userId);
  if (!settings) return { ok: false, reason: "not_found" };
  const now = clock.now();
  const today = localDate(now, settings.timeZone);

  const result = await db.transaction(async (tx) => {
    const [practice] = await tx
      .select({ title: practices.title, state: practices.state, kind: practices.kind })
      .from(practices)
      .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)))
      .for("update");
    if (!practice) return { ok: false as const, reason: "not_found" as const };
    const [experiment] = await tx
      .select({
        id: experiments.id,
        startDate: experiments.startDate,
        endDate: experiments.endDate,
        waitingForRiskCheck: experiments.waitingForRiskCheck,
      })
      .from(experiments)
      .where(unreviewed(userId, practiceId))
      .for("update");
    if (practice.state !== "experimenting" || !experiment || experiment.waitingForRiskCheck)
      return { ok: false as const, reason: "not_in_experiment" as const };

    let adjusted: { title: string; weekdays: number[]; days: number } | null = null;
    if (outcome === "adjusted") {
      const current = (await scheduleVersions(tx, userId, [practiceId])).get(practiceId) ?? [];
      const checked = checkPracticeInput({
        kind: "habit",
        title: input.title ?? practice.title,
        weekdays: input.weekdays ?? weekdaysOn(current, today) ?? [],
      });
      if (!checked.ok) return { ok: false as const, reason: checked.reason as ReviewFailure };
      const days =
        input.experimentDays ?? daysBetween(experiment.startDate, experiment.endDate) + 1;
      if (!Number.isInteger(days) || days < EXPERIMENT_DAYS.min || days > EXPERIMENT_DAYS.max)
        return { ok: false as const, reason: "invalid_length" as const };
      adjusted = { title: checked.practice.title, weekdays: checked.practice.weekdays ?? [], days };
    }

    await tx
      .update(experiments)
      .set({ outcome, reviewNote: note, reviewedAt: now })
      .where(eq(experiments.id, experiment.id));

    if (!adjusted) {
      await tx
        .update(practices)
        .set({ state: outcome === "integrated" ? "established" : "inactive", updatedAt: now })
        .where(eq(practices.id, practiceId));
      return { ok: true as const, retitled: false };
    }

    const retitled = adjusted.title !== practice.title;
    await scheduleFrom(tx, userId, practiceId, adjusted.weekdays, today, now);
    await tx
      .update(practices)
      .set({
        title: adjusted.title,
        updatedAt: now,
        ...(retitled ? freshRiskCheck(now) : {}),
      })
      .where(eq(practices.id, practiceId));
    // Dated from today for now; a waiting one is dated again when it starts.
    await tx.insert(experiments).values({
      id: randomUUID(),
      userId,
      practiceId,
      startDate: today,
      endDate: addDays(today, adjusted.days - 1),
      waitingForRiskCheck: retitled,
      createdAt: now,
    });
    return { ok: true as const, retitled };
  });
  if (!result.ok) return result;
  if (result.retitled) await queue?.send(practiceId, { kind: "risk_check" });
  return { ok: true, outcome, waitingForRiskCheck: result.retitled };
}

/** Stops one of the user's Established Habits: it becomes inactive (P47). */
export async function stopHabit(
  { db, clock }: Dependencies,
  userId: string,
  practiceId: string
): Promise<{ ok: true } | { ok: false; reason: "not_found" | "not_established" }> {
  return changeState(db, clock, userId, practiceId, "established", "inactive", "not_established");
}

/**
 * Puts one of the user's inactive Habits back in the Adoption Queue. Adopting
 * it again starts a new Experiment and goes through every check (P48).
 */
export async function requeuePractice(
  { db, clock }: Dependencies,
  userId: string,
  practiceId: string
): Promise<{ ok: true } | { ok: false; reason: "not_found" | "not_inactive" }> {
  return changeState(db, clock, userId, practiceId, "inactive", "queued", "not_inactive");
}

async function changeState<Refusal extends string>(
  db: Database,
  clock: Clock,
  userId: string,
  practiceId: string,
  from: "established" | "inactive",
  to: "inactive" | "queued",
  refusal: Refusal
): Promise<{ ok: true } | { ok: false; reason: "not_found" | Refusal }> {
  const updated = await db
    .update(practices)
    .set({ state: to, updatedAt: clock.now() })
    .where(
      and(eq(practices.userId, userId), eq(practices.id, practiceId), eq(practices.state, from))
    )
    .returning({ id: practices.id });
  if (updated.length > 0) return { ok: true };
  const exists = await db.$count(
    practices,
    and(eq(practices.userId, userId), eq(practices.id, practiceId))
  );
  return { ok: false, reason: exists ? refusal : "not_found" };
}
