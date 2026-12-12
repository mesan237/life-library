// Practice module: the wording risk check and a Practice's Risk level and
// evidence warning (M2 ticket 02; P27, P41, P42, P48; AI spec §3.9).
// Re-exported from ./index; other modules use it only through there.
import { and, eq, inArray, lt, lte, sql } from "drizzle-orm";
import { getSettings } from "../account";
import { assessPracticeRisk, runTask, type GatewayDependencies, type RiskLevel } from "../ai";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { practices } from "../db/schema";
import { latestVerdicts } from "../evaluation";
import { claimRisksOf } from "../library";
import { log } from "../log";
import {
  afterFailure,
  EARLY_TOLERANCE_MS,
  LOST_JOB_AFTER_MS,
  STUCK_AFTER_MS,
  type WorkReason,
} from "../processing/lifecycle";

/** Sends "run this risk check" jobs; the processing queue in production. */
export type RiskCheckQueue = {
  send(id: string, options?: { delaySeconds?: number; kind?: "risk_check" }): Promise<void>;
};

export type RiskCheckStatus = "pending" | "running" | "completed" | "failed" | "skipped";

export type RiskCheck = {
  status: RiskCheckStatus;
  /** Shown when the check failed or was skipped, or is paused by the global cap. */
  reason: WorkReason | null;
};

/** The columns that put a Practice's risk check back to "waiting to run now". */
export function freshRiskCheck(now: Date) {
  return {
    riskCheckStatus: "pending" as const,
    riskCheckReason: null,
    riskCheckLevel: null,
    riskCheckRetries: 0,
    riskCheckNextAttemptAt: now,
    riskCheckPromptVersion: null,
    riskCheckUpdatedAt: now,
  };
}

/** The check matches the wording it was run on: a newer title or why supersedes it. */
const sameWording = (sent: { title: string; why: string | null; kind: string }) =>
  and(
    eq(practices.title, sent.title),
    sql`${practices.why} is not distinct from ${sent.why}`,
    eq(practices.kind, sent.kind as "habit" | "action")
  );

/**
 * Runs one Practice's risk check: claims it, asks the AI, and saves the level
 * only if the Practice's wording is still the one that was sent. Returns the
 * delay before an automatic retry when one was scheduled, so the caller can queue it.
 */
export async function runRiskCheck(
  deps: GatewayDependencies,
  practiceId: string
): Promise<{ retryInSeconds: number } | null> {
  const { db, clock } = deps;
  const now = clock.now();
  const [claimed] = await db
    .update(practices)
    .set({ riskCheckStatus: "running", riskCheckUpdatedAt: now })
    .where(
      and(
        eq(practices.id, practiceId),
        eq(practices.riskCheckStatus, "pending"),
        lte(practices.riskCheckNextAttemptAt, new Date(now.getTime() + EARLY_TOLERANCE_MS))
      )
    )
    .returning({
      userId: practices.userId,
      title: practices.title,
      why: practices.why,
      kind: practices.kind,
      retries: practices.riskCheckRetries,
    });
  if (!claimed) return null; // Already handled, not due yet, superseded or deleted.

  const settings = await getSettings(db, claimed.userId);
  if (!settings) return null;
  const sent = { title: claimed.title, why: claimed.why, kind: claimed.kind };
  const result = await runTask(deps, assessPracticeRisk, sent, { id: claimed.userId, ...settings });
  const stillCurrent = and(
    eq(practices.id, practiceId),
    eq(practices.riskCheckStatus, "running"),
    sameWording(sent)
  );

  if (result.ok) {
    const saved = await db
      .update(practices)
      .set({
        riskCheckStatus: "completed",
        riskCheckReason: null,
        riskCheckLevel: result.value.riskLevel,
        riskCheckPromptVersion: result.promptVersion,
        riskCheckUpdatedAt: clock.now(),
      })
      .where(stillCurrent)
      .returning({ id: practices.id });
    log.info("practice.risk_check_completed", { practiceId, saved: saved.length > 0 });
    return null;
  }

  const next = afterFailure(result.reason, claimed.retries, clock.now());
  const updated = await db
    .update(practices)
    .set({
      riskCheckStatus: next.set.status,
      riskCheckReason: next.set.reason,
      ...(next.set.retries === undefined ? {} : { riskCheckRetries: next.set.retries }),
      ...(next.set.nextAttemptAt ? { riskCheckNextAttemptAt: next.set.nextAttemptAt } : {}),
      riskCheckUpdatedAt: next.set.updatedAt,
    })
    .where(stillCurrent)
    .returning({ id: practices.id });
  log.warn("practice.risk_check_attempt_failed", {
    practiceId,
    status: next.set.status,
    reason: result.reason,
    retries: claimed.retries,
  });
  if (updated.length === 0) return null; // Superseded by newer wording, which has its own job.
  return next.retryInSeconds === null ? null : { retryInSeconds: next.retryInSeconds };
}

/** Puts one of the user's failed or skipped risk checks back to pending and queues it. */
export async function retryRiskCheck(
  { db, clock, queue }: { db: Database; clock: Clock; queue: RiskCheckQueue },
  userId: string,
  practiceId: string
): Promise<{ ok: true } | { ok: false; reason: "not_found" | "not_retryable" }> {
  const [reset] = await db
    .update(practices)
    .set(freshRiskCheck(clock.now()))
    .where(
      and(
        eq(practices.userId, userId),
        eq(practices.id, practiceId),
        inArray(practices.riskCheckStatus, ["failed", "skipped"])
      )
    )
    .returning({ id: practices.id });
  if (reset) {
    await queue.send(reset.id, { kind: "risk_check" });
    return { ok: true };
  }
  const exists = await db.$count(
    practices,
    and(eq(practices.userId, userId), eq(practices.id, practiceId))
  );
  return { ok: false, reason: exists ? "not_retryable" : "not_found" };
}

/**
 * Recovers risk checks whose job was lost, as the processing sweep does for
 * steps. Returns the ids of the Practices to queue.
 */
export async function sweepRiskChecks({ db, clock }: { db: Database; clock: Clock }) {
  const now = clock.now().getTime();
  const recovered = await db
    .update(practices)
    .set({
      riskCheckStatus: "pending",
      riskCheckNextAttemptAt: new Date(now),
      riskCheckUpdatedAt: new Date(now),
    })
    .where(
      and(
        eq(practices.riskCheckStatus, "running"),
        lt(practices.riskCheckUpdatedAt, new Date(now - STUCK_AFTER_MS))
      )
    )
    .returning({ id: practices.id });
  const lost = await db
    .select({ id: practices.id })
    .from(practices)
    .where(
      and(
        eq(practices.riskCheckStatus, "pending"),
        lt(practices.riskCheckNextAttemptAt, new Date(now - LOST_JOB_AFTER_MS))
      )
    )
    .limit(500);
  return [...recovered, ...lost].map((row) => row.id);
}

const ORDER: readonly RiskLevel[] = ["low", "elevated", "high"];
const highest = (levels: RiskLevel[]): RiskLevel =>
  levels.reduce<RiskLevel>((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), "low");

export type PracticeRisk = {
  /** The highest of its Discovery's Claims and its completed wording check (P27, P41). */
  level: RiskLevel;
  /** False while the wording check has not completed for the current wording. */
  checked: boolean;
  /** The level Adoption uses: at least Elevated while unchecked (P41). */
  adoptionLevel: RiskLevel;
  /** A Claim of its Discovery has a latest Verdict of Not supported (P28, P42). */
  notSupported: boolean;
};

type RiskInput = {
  id: string;
  discoveryId: string | null;
  riskCheck: RiskCheck;
  riskCheckLevel: RiskLevel | null;
};

/**
 * The current Risk level and evidence warning of each Practice given, by id.
 * Computed when asked, never stored, so they follow re-extraction and new
 * Evaluations; they never undo an Adoption (P48).
 */
export async function risksOf(
  { db }: { db: Database },
  userId: string,
  list: readonly RiskInput[]
): Promise<Map<string, PracticeRisk>> {
  const discoveryIds = [
    ...new Set(list.flatMap((practice) => (practice.discoveryId ? [practice.discoveryId] : []))),
  ];
  const claimsByDiscovery = await claimRisksOf({ db }, userId, discoveryIds);
  const verdicts = await latestVerdicts(
    { db },
    userId,
    [...claimsByDiscovery.values()].flat().map((claim) => claim.id)
  );
  return new Map(
    list.map((practice) => {
      const claims = practice.discoveryId
        ? (claimsByDiscovery.get(practice.discoveryId) ?? [])
        : [];
      const checked = practice.riskCheck.status === "completed" && practice.riskCheckLevel !== null;
      const level = highest([
        ...claims.map((claim) => claim.riskLevel),
        ...(checked && practice.riskCheckLevel ? [practice.riskCheckLevel] : []),
      ]);
      return [
        practice.id,
        {
          level,
          checked,
          adoptionLevel: checked ? level : highest([level, "elevated"]),
          notSupported: claims.some((claim) => verdicts.get(claim.id)?.verdict === "not_supported"),
        },
      ];
    })
  );
}
