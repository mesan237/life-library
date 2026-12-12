// Practice module: Adoption and the start of an Experiment (M2 ticket 03;
// P33–P35, P40–P42, P50; M2 spec, "Adoption"). Re-exported from ./index.
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull } from "drizzle-orm";
import { lockPracticeSettings } from "../account";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { experiments, practices } from "../db/schema";
import { addDays, localDate } from "../local-date";
import { risksOf } from "./risk";

export const EXPERIMENT_DAYS = { min: 7, max: 60, default: 21 } as const;

export type AdoptInput = {
  /** For a Habit: 7 to 60, 21 when left out. Ignored for an Action. */
  experimentDays?: number | undefined;
  /** The user ticked "I understand" under the Elevated message. */
  acknowledgedElevated: boolean;
  /** The user ticked "I understand" under the Not-supported warning. */
  acknowledgedNotSupported: boolean;
};

export type AdoptFailure =
  | "not_found"
  | "not_queued"
  | "high_risk"
  | "acknowledgment_required"
  | "limit_reached"
  | "invalid_length";

export type AdoptResult =
  | { ok: true; experiment: { startDate: string; endDate: string } | null }
  | {
      ok: false;
      reason: AdoptFailure;
      /** For acknowledgment_required: which warnings still need "I understand". */
      missing?: Array<"elevated" | "not_supported">;
    };

/** Unreviewed Experiments of the user: active or review due. Both count toward the limit (P34). */
const openExperiments = (userId: string) =>
  and(eq(experiments.userId, userId), isNull(experiments.reviewedAt));

/**
 * Adopts one of the user's queued Practices, in one transaction (M2 spec,
 * "Adoption"). Checks, in order: queued; not High; the acknowledgments the
 * Risk level and evidence call for; for a Habit, the limit and the length.
 * A Habit then starts an Experiment on the user's local today; an Action opens.
 */
export async function adoptPractice(
  { db, clock }: { db: Database; clock: Clock },
  userId: string,
  practiceId: string,
  input: AdoptInput
): Promise<AdoptResult> {
  return db.transaction(async (tx): Promise<AdoptResult> => {
    // Locking the user first serialises Adoptions, so the limit is counted one at a time.
    const settings = await lockPracticeSettings(tx, userId);
    if (!settings) return { ok: false, reason: "not_found" };
    const [practice] = await tx
      .select({
        id: practices.id,
        kind: practices.kind,
        state: practices.state,
        discoveryId: practices.discoveryId,
        riskCheckStatus: practices.riskCheckStatus,
        riskCheckLevel: practices.riskCheckLevel,
      })
      .from(practices)
      .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)))
      .for("update");
    if (!practice) return { ok: false, reason: "not_found" };
    if (practice.state !== "queued") return { ok: false, reason: "not_queued" };

    const risk = (
      await risksOf({ db: tx }, userId, [
        {
          id: practice.id,
          discoveryId: practice.discoveryId,
          riskCheck: { status: practice.riskCheckStatus, reason: null },
          riskCheckLevel: practice.riskCheckLevel,
        },
      ])
    ).get(practice.id);
    if (!risk) return { ok: false, reason: "not_found" };
    if (risk.adoptionLevel === "high") return { ok: false, reason: "high_risk" };
    const missing: Array<"elevated" | "not_supported"> = [];
    if (risk.adoptionLevel === "elevated" && !input.acknowledgedElevated) missing.push("elevated");
    if (risk.notSupported && !input.acknowledgedNotSupported) missing.push("not_supported");
    if (missing.length > 0) return { ok: false, reason: "acknowledgment_required", missing };

    const now = clock.now();
    if (practice.kind === "action") {
      await tx
        .update(practices)
        .set({ state: "open", updatedAt: now })
        .where(eq(practices.id, practice.id));
      return { ok: true, experiment: null };
    }

    const running = await tx.$count(experiments, openExperiments(userId));
    if (running >= settings.experimentLimit) return { ok: false, reason: "limit_reached" };
    const days = input.experimentDays ?? EXPERIMENT_DAYS.default;
    if (!Number.isInteger(days) || days < EXPERIMENT_DAYS.min || days > EXPERIMENT_DAYS.max)
      return { ok: false, reason: "invalid_length" };

    const startDate = localDate(now, settings.timeZone);
    const endDate = addDays(startDate, days - 1);
    await tx
      .update(practices)
      .set({ state: "experimenting", updatedAt: now })
      .where(eq(practices.id, practice.id));
    await tx.insert(experiments).values({
      id: randomUUID(),
      userId,
      practiceId: practice.id,
      startDate,
      endDate,
      createdAt: now,
    });
    return { ok: true, experiment: { startDate, endDate } };
  });
}

export type ActiveExperiment = {
  practiceId: string;
  title: string;
  startDate: string;
  endDate: string;
};

/** The user's unreviewed Experiments (active or review due), ending soonest first. */
export async function activeExperiments(
  { db }: { db: Database },
  userId: string
): Promise<ActiveExperiment[]> {
  return db
    .select({
      practiceId: experiments.practiceId,
      title: practices.title,
      startDate: experiments.startDate,
      endDate: experiments.endDate,
    })
    .from(experiments)
    .innerJoin(practices, eq(practices.id, experiments.practiceId))
    .where(openExperiments(userId))
    .orderBy(asc(experiments.endDate), asc(practices.title));
}

/** The Habit's unreviewed Experiment, if it has one. */
export async function currentExperiment(
  { db }: { db: Database },
  userId: string,
  practiceId: string
): Promise<{ startDate: string; endDate: string } | null> {
  const [row] = await db
    .select({ startDate: experiments.startDate, endDate: experiments.endDate })
    .from(experiments)
    .where(and(openExperiments(userId), eq(experiments.practiceId, practiceId)));
  return row ?? null;
}
