// Practice module: Practice suggestions (M2 ticket 07; AI spec §3.8; M2 spec,
// "Practice suggestions"). One set per Discovery, run in the worker like a
// processing step; asking again replaces it. Re-exported from ./index.
import { randomUUID } from "node:crypto";
import { and, eq, lt, lte } from "drizzle-orm";
import { getSettings } from "../account";
import {
  runTask,
  suggestPractices,
  type GatewayDependencies,
  type SuggestClaim,
  type Suggestion,
} from "../ai";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { practiceSuggestionSets, type StoredSuggestion } from "../db/schema";
import { latestVerdicts } from "../evaluation";
import { getDiscovery, ownsDiscovery } from "../library";
import { log } from "../log";
import {
  afterFailure,
  EARLY_TOLERANCE_MS,
  LOST_JOB_AFTER_MS,
  STUCK_AFTER_MS,
  type WorkReason,
} from "../processing/lifecycle";
import { EVERY_DAY } from "./input";

/** Sends "run these suggestions" jobs; the processing queue in production. */
export type SuggestionQueue = {
  send(id: string, options?: { kind?: "suggestions" }): Promise<void>;
};

export type SuggestionSet = {
  status: "pending" | "running" | "completed" | "failed" | "skipped";
  /** Why it failed or was skipped, or that the global cap paused it. */
  reason: WorkReason | null;
  /** Once completed: up to 3; empty when the Discovery had nothing to act on. */
  suggestions: StoredSuggestion[];
};

const WEEKDAYS = [1, 2, 3, 4, 5];

/** The columns that make a set "waiting to run now". */
const fresh = (now: Date) => ({
  status: "pending" as const,
  reason: null,
  retries: 0,
  nextAttemptAt: now,
  promptVersion: null,
  suggestions: null,
  updatedAt: now,
});

/**
 * Asks for suggestions on one of the user's Discoveries (story 6): replaces any
 * earlier set with a fresh one and queues it. Nothing is adopted (P26).
 */
export async function requestSuggestions(
  { db, clock, queue }: { db: Database; clock: Clock; queue?: SuggestionQueue | undefined },
  userId: string,
  discoveryId: string
): Promise<{ ok: true; setId: string } | { ok: false; reason: "discovery_not_found" }> {
  if (!(await ownsDiscovery({ db }, userId, discoveryId)))
    return { ok: false, reason: "discovery_not_found" };
  const now = clock.now();
  const [set] = await db
    .insert(practiceSuggestionSets)
    .values({ id: randomUUID(), userId, discoveryId, ...fresh(now), createdAt: now })
    .onConflictDoUpdate({
      target: practiceSuggestionSets.discoveryId,
      set: { ...fresh(now), createdAt: now },
    })
    .returning({ id: practiceSuggestionSets.id });
  if (!set) return { ok: false, reason: "discovery_not_found" };
  await queue?.send(set.id, { kind: "suggestions" });
  return { ok: true, setId: set.id };
}

/** The latest suggestions for one of the user's Discoveries, or null if none were asked for. */
export async function suggestionsOf(
  { db }: { db: Database },
  userId: string,
  discoveryId: string
): Promise<SuggestionSet | null> {
  const [row] = await db
    .select({
      status: practiceSuggestionSets.status,
      reason: practiceSuggestionSets.reason,
      suggestions: practiceSuggestionSets.suggestions,
    })
    .from(practiceSuggestionSets)
    .where(
      and(
        eq(practiceSuggestionSets.userId, userId),
        eq(practiceSuggestionSets.discoveryId, discoveryId)
      )
    );
  if (!row) return null;
  return {
    status: row.status,
    reason:
      row.status === "failed" ||
      row.status === "skipped" ||
      (row.status === "pending" && row.reason === "global_cap_reached")
        ? (row.reason as WorkReason | null)
        : null,
    suggestions: row.suggestions ?? [],
  };
}

const stored = (suggestion: Suggestion, ids: Map<string, string>): StoredSuggestion => ({
  title: suggestion.title,
  kind: suggestion.kind,
  weekdays:
    suggestion.schedule === "every_day"
      ? [...EVERY_DAY]
      : suggestion.schedule === "weekdays"
        ? WEEKDAYS
        : null,
  why: suggestion.why,
  claimIds: suggestion.claim_ids.map((id) => ids.get(id) ?? id),
});

/**
 * Runs one suggestion set: claims it, sends the Discovery and its Claims that
 * aren't High (AI spec §3.8), and saves up to 3 suggestions. Returns the delay
 * before an automatic retry when one was scheduled, so the caller can queue it.
 */
export async function runSuggestions(
  deps: GatewayDependencies,
  setId: string
): Promise<{ retryInSeconds: number } | null> {
  const { db, clock } = deps;
  const now = clock.now();
  const [claimed] = await db
    .update(practiceSuggestionSets)
    .set({ status: "running", updatedAt: now })
    .where(
      and(
        eq(practiceSuggestionSets.id, setId),
        eq(practiceSuggestionSets.status, "pending"),
        lte(practiceSuggestionSets.nextAttemptAt, new Date(now.getTime() + EARLY_TOLERANCE_MS))
      )
    )
    .returning({
      userId: practiceSuggestionSets.userId,
      discoveryId: practiceSuggestionSets.discoveryId,
      retries: practiceSuggestionSets.retries,
      createdAt: practiceSuggestionSets.createdAt,
    });
  if (!claimed) return null; // Already handled, not due yet, replaced or deleted.

  // Only this run of this set may save: a newer request resets createdAt.
  const stillCurrent = and(
    eq(practiceSuggestionSets.id, setId),
    eq(practiceSuggestionSets.status, "running"),
    eq(practiceSuggestionSets.createdAt, claimed.createdAt)
  );
  const [settings, discovery] = await Promise.all([
    getSettings(db, claimed.userId),
    getDiscovery({ db }, claimed.userId, claimed.discoveryId),
  ]);
  if (!settings || !discovery) return null;

  // High-risk Claims are never sent, so nothing can be built on them.
  const eligible = discovery.claims.filter((claim) => claim.riskLevel !== "high");
  const verdicts = await latestVerdicts(
    { db },
    claimed.userId,
    eligible.map((claim) => claim.id)
  );
  const localIds = new Map<string, string>();
  const claims: SuggestClaim[] = eligible.map((claim, index) => {
    const id = `k${String(index + 1)}`;
    localIds.set(id, claim.id);
    return {
      id,
      text: claim.text,
      riskLevel: claim.riskLevel === "elevated" ? "elevated" : "low",
      verdict: verdicts.get(claim.id)?.verdict ?? null,
    };
  });

  if (claims.length === 0) {
    // Nothing to build on: no call, no cost.
    await db
      .update(practiceSuggestionSets)
      .set({ status: "completed", reason: null, suggestions: [], updatedAt: clock.now() })
      .where(stillCurrent);
    log.info("practice.suggestions_completed", { setId, count: 0, called: false });
    return null;
  }

  const result = await runTask(
    deps,
    suggestPractices,
    { discovery: discovery.text, summary: discovery.summary, claims },
    { id: claimed.userId, ...settings }
  );
  if (result.ok) {
    const suggestions = result.value.suggestions.map((suggestion) => stored(suggestion, localIds));
    await db
      .update(practiceSuggestionSets)
      .set({
        status: "completed",
        reason: null,
        suggestions,
        promptVersion: result.promptVersion,
        updatedAt: clock.now(),
      })
      .where(stillCurrent);
    log.info("practice.suggestions_completed", { setId, count: suggestions.length, called: true });
    return null;
  }

  const next = afterFailure(result.reason, claimed.retries, clock.now());
  const updated = await db
    .update(practiceSuggestionSets)
    .set({
      status: next.set.status,
      reason: next.set.reason,
      ...(next.set.retries === undefined ? {} : { retries: next.set.retries }),
      ...(next.set.nextAttemptAt ? { nextAttemptAt: next.set.nextAttemptAt } : {}),
      updatedAt: next.set.updatedAt,
    })
    .where(stillCurrent)
    .returning({ id: practiceSuggestionSets.id });
  log.warn("practice.suggestions_attempt_failed", {
    setId,
    status: next.set.status,
    reason: result.reason,
    retries: claimed.retries,
  });
  if (updated.length === 0) return null;
  return next.retryInSeconds === null ? null : { retryInSeconds: next.retryInSeconds };
}

/** Recovers suggestion sets whose job was lost, as the processing sweep does for steps. */
export async function sweepSuggestions({ db, clock }: { db: Database; clock: Clock }) {
  const now = clock.now().getTime();
  const recovered = await db
    .update(practiceSuggestionSets)
    .set({ status: "pending", nextAttemptAt: new Date(now), updatedAt: new Date(now) })
    .where(
      and(
        eq(practiceSuggestionSets.status, "running"),
        lt(practiceSuggestionSets.updatedAt, new Date(now - STUCK_AFTER_MS))
      )
    )
    .returning({ id: practiceSuggestionSets.id });
  const lost = await db
    .select({ id: practiceSuggestionSets.id })
    .from(practiceSuggestionSets)
    .where(
      and(
        eq(practiceSuggestionSets.status, "pending"),
        lt(practiceSuggestionSets.nextAttemptAt, new Date(now - LOST_JOB_AFTER_MS))
      )
    )
    .limit(500);
  return [...recovered, ...lost].map((row) => row.id);
}

/** One suggestion of one of the user's Discoveries, to pre-fill the Practice form. */
export async function suggestionOf(
  { db }: { db: Database },
  userId: string,
  discoveryId: string,
  index: number
): Promise<StoredSuggestion | null> {
  const set = await suggestionsOf({ db }, userId, discoveryId);
  if (set?.status !== "completed") return null;
  return set.suggestions[index] ?? null;
}
