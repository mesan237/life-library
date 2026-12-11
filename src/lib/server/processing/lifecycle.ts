// What happens after an attempt at a unit of AI work (a processing step or an
// Evaluation) that produced no result (AI spec §4). Shared so both behave the same.
import { nextMonthStart, type GatewayFailure } from "../ai";
import type { FetchFailure } from "../fetcher";

/** Reason codes stored on failed, skipped or paused work (AI spec §4). */
export type WorkReason = GatewayFailure | FetchFailure | "evidence_search_error";

/** Waits before automatic retries 1, 2 and 3 of a transient error. */
export const RETRY_DELAYS_SECONDS = [30, 120, 600] as const;

/** Running work not heard from for this long is assumed lost (worker crash) and run again. */
export const STUCK_AFTER_MS = 15 * 60_000;
/** Pending work due this long ago without having run has probably lost its job. */
export const LOST_JOB_AFTER_MS = 60_000;
/** How early a job may arrive, relative to the next attempt, and still run. */
export const EARLY_TOLERANCE_MS = 5_000;

/** Reasons retried automatically; anything else fails or skips at once. */
const TRANSIENT: ReadonlySet<WorkReason> = new Set<WorkReason>([
  "provider_error",
  "evidence_search_error",
  "content_timeout",
]);
/** Reasons that skip work rather than fail it. */
const SKIPPING: ReadonlySet<WorkReason> = new Set<WorkReason>([
  "ai_off",
  "account_deletion",
  "quota_reached",
  "content_not_found",
  "content_blocked",
  "content_unsupported",
  "content_too_large",
  "content_no_text",
]);

export type AfterFailure = {
  /** The columns to store. */
  set: {
    status: "pending" | "failed" | "skipped";
    reason: WorkReason;
    retries?: number;
    nextAttemptAt?: Date;
    updatedAt: Date;
  };
  /** Set when an automatic retry was scheduled: queue the work again after this delay. */
  retryInSeconds: number | null;
};

/**
 * The new state of work whose attempt ended with `reason`, after `retries`
 * automatic retries so far:
 * - the global cap keeps it pending until the month resets (the sweep runs it then);
 * - a transient error is retried after 30 s, 2 min and 10 min, then fails;
 * - AI off and quota reached skip it; anything else fails it at once.
 */
export function afterFailure(reason: WorkReason, retries: number, now: Date): AfterFailure {
  if (reason === "global_cap_reached") {
    return {
      set: { status: "pending", reason, nextAttemptAt: nextMonthStart(now), updatedAt: now },
      retryInSeconds: null,
    };
  }
  const delay = RETRY_DELAYS_SECONDS[retries];
  if (TRANSIENT.has(reason) && delay !== undefined) {
    return {
      set: {
        status: "pending",
        reason,
        retries: retries + 1,
        nextAttemptAt: new Date(now.getTime() + delay * 1000),
        updatedAt: now,
      },
      retryInSeconds: delay,
    };
  }
  return {
    set: { status: SKIPPING.has(reason) ? "skipped" : "failed", reason, updatedAt: now },
    retryInSeconds: null,
  };
}
