// Evaluation module: evidence search, Evaluations, Verdicts and Evidence (M1 spec,
// "Evaluation procedure"; ADR 0001). An Evaluation cites only documents retrieved
// for it, and every check of AI spec §3.6 must pass before anything is saved.
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, lt, lte } from "drizzle-orm";
import { getSettings } from "../account";
import {
  assessClaim,
  runTask,
  writeQueries,
  type GatewayDependencies,
  type Language,
  type Verdict,
} from "../ai";
import type { Database } from "../db";
import { evaluations, evidence, type STEP_STATUSES } from "../db/schema";
import { getClaim } from "../library";
import { log } from "../log";
import {
  afterFailure,
  EARLY_TOLERANCE_MS,
  LOST_JOB_AFTER_MS,
  STUCK_AFTER_MS,
  type WorkReason,
} from "../processing/lifecycle";
import { combineSearches } from "./combined";
import { createEuropePmcSearch } from "./europe-pmc";
import { createPubmedSearch } from "./pubmed";
import { createOpenAlexSearch, type Candidate, type EvidenceSearch } from "./search";

export {
  abstractFromInvertedIndex,
  createOpenAlexSearch,
  normalizeDoi,
  plainText,
  searchTerms,
} from "./search";
export { combineSearches } from "./combined";
export { createEuropePmcSearch } from "./europe-pmc";
export { createPubmedSearch, createRateLimiter, parsePubmedArticles } from "./pubmed";

/** The production evidence search: OpenAlex, Europe PMC and PubMed together (ADR 0005). */
export function createEvidenceSearch(keys: {
  openAlexApiKey?: string | undefined;
  ncbiApiKey?: string | undefined;
}): EvidenceSearch {
  return combineSearches([
    createOpenAlexSearch({ apiKey: keys.openAlexApiKey }),
    createEuropePmcSearch(),
    createPubmedSearch({ apiKey: keys.ncbiApiKey }),
  ]);
}
export type { Candidate, EvidenceSearch, SearchResult } from "./search";
export type { Verdict };

export type EvaluationDependencies = GatewayDependencies & { search: EvidenceSearch };

/** Search budget per Claim (M1 spec, decision 2). */
export const MAX_CANDIDATES = 10;
/** Longest abstract excerpt sent to the model per candidate (AI spec §3.6). */
const MODEL_EXCERPT_LENGTH = 1500;
/** Longest excerpt stored with Evidence, for display. */
const DISPLAY_EXCERPT_LENGTH = 300;

/** The explanation of an Evaluation that found no research at all; no model call is made. */
const NOTHING_FOUND: Record<Language, string> = {
  en: "No research about this claim was found in the scholarly databases searched. This does not mean the claim is false: it may simply not have been studied, or be described in other words.",
  fr: "Aucune recherche sur cette affirmation n'a été trouvée dans les bases de données scientifiques consultées. Cela ne veut pas dire qu'elle est fausse : elle n'a peut-être pas été étudiée, ou est décrite avec d'autres mots.",
};

/** "openalex:4,europepmc:3,pubmed:3", for logs: where candidates came from, never what they say. */
function providerCounts(candidates: Candidate[]): string {
  const counts = new Map<string, number>();
  for (const candidate of candidates)
    counts.set(candidate.provider, (counts.get(candidate.provider) ?? 0) + 1);
  return [...counts].map(([provider, count]) => `${provider}:${String(count)}`).join(",");
}

/** Cuts text at a word boundary so it is at most `length` characters, marking the cut. */
function excerpt(text: string, length: number): string {
  if (text.length <= length) return text;
  const cut = text.slice(0, length - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > length / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Creates one pending Evaluation per Claim. Meant to run inside the transaction
 * that stores the Claims; queue the returned ids after it commits.
 */
export async function createEvaluations(
  db: Database,
  userId: string,
  claimIds: string[],
  now: Date
): Promise<string[]> {
  if (claimIds.length === 0) return [];
  const rows = claimIds.map((claimId) => ({
    id: randomUUID(),
    userId,
    claimId,
    nextAttemptAt: now,
    createdAt: now,
    updatedAt: now,
  }));
  await db.insert(evaluations).values(rows);
  return rows.map((row) => row.id);
}

/**
 * Runs one Evaluation (M1 spec, "Evaluation procedure"): write queries, search,
 * then assess, or Insufficient evidence with no model call when nothing was
 * found. The Verdict and its Evidence are saved in one transaction. Returns the
 * delay before an automatic retry when one was scheduled.
 */
export async function runEvaluation(
  deps: EvaluationDependencies,
  evaluationId: string
): Promise<{ retryInSeconds: number } | null> {
  const { db, clock } = deps;
  const now = clock.now();
  const [evaluation] = await db
    .update(evaluations)
    .set({ status: "running", updatedAt: now })
    .where(
      and(
        eq(evaluations.id, evaluationId),
        eq(evaluations.status, "pending"),
        lte(evaluations.nextAttemptAt, new Date(now.getTime() + EARLY_TOLERANCE_MS))
      )
    )
    .returning();
  if (!evaluation) return null; // Already handled, not due yet, or deleted with its Claim.

  const { userId, claimId } = evaluation;
  const [settings, claim] = await Promise.all([
    getSettings(db, userId),
    getClaim({ db }, userId, claimId),
  ]);
  if (!settings || !claim) return null;
  const user = { id: userId, ...settings };

  const fail = async (reason: WorkReason) => {
    const next = afterFailure(reason, evaluation.retries, clock.now());
    await db.update(evaluations).set(next.set).where(eq(evaluations.id, evaluationId));
    log.warn("evaluation.attempt_failed", {
      status: next.set.status,
      reason,
      retries: evaluation.retries,
    });
    return next.retryInSeconds === null ? null : { retryInSeconds: next.retryInSeconds };
  };

  // With AI off, nothing goes to the AI provider or the evidence APIs (M1 spec, Privacy).
  if (settings.deletionScheduled) return fail("account_deletion");
  if (!settings.aiEnabled) return fail("ai_off");

  // 1. Write search queries.
  const written = await runTask(
    deps,
    writeQueries,
    { claim: claim.text, language: claim.language },
    user
  );
  if (!written.ok) return fail(written.reason);
  const queries = written.value.queries;

  // 2. Search.
  const retrievedAt = clock.now();
  const found = await deps.search.search(queries, { limit: MAX_CANDIDATES });
  if (!found.ok) return fail("evidence_search_error");
  const candidates = found.candidates.slice(0, MAX_CANDIDATES);

  // 3. Nothing came back: Insufficient evidence, with no further model call.
  if (candidates.length === 0) {
    await db
      .update(evaluations)
      .set({
        status: "completed",
        reason: null,
        verdict: "insufficient_evidence",
        explanation: NOTHING_FOUND[settings.preferredLanguage],
        queries,
        model: null,
        promptVersion: written.promptVersion,
        updatedAt: clock.now(),
        completedAt: clock.now(),
      })
      .where(eq(evaluations.id, evaluationId));
    log.info("evaluation.completed", { verdict: "insufficient_evidence", candidates: 0 });
    return null;
  }

  // 4. Assess, with local ids so the model never sees or produces provider ids.
  const local = candidates.map((candidate, index) => ({
    id: `c${String(index + 1)}`,
    candidate,
  }));
  const assessed = await runTask(
    deps,
    assessClaim,
    {
      claim: claim.text,
      candidates: local.map(({ id, candidate }) => ({
        id,
        title: candidate.title,
        year: candidate.year,
        venue: candidate.venue,
        publicationType: candidate.publicationType,
        excerpt: excerpt(candidate.abstract, MODEL_EXCERPT_LENGTH),
      })),
    },
    user
  );
  // 5. Validation (schema and every §3.6 check) happened in the gateway.
  if (!assessed.ok) return fail(assessed.reason);
  const { verdict, explanation, relied_on, supporting, contradicting } = assessed.value;

  // 6. Save the Verdict and the Evidence it relied on, together.
  const byId = new Map(local.map(({ id, candidate }) => [id, candidate]));
  const relied = [...new Set(relied_on)]
    .map((id) => ({ id, candidate: byId.get(id) }))
    .filter((item): item is { id: string; candidate: Candidate } => item.candidate !== undefined);
  await db.transaction(async (tx) => {
    await tx
      .update(evaluations)
      .set({
        status: "completed",
        reason: null,
        verdict,
        explanation,
        queries,
        model: deps.models.model,
        promptVersion: assessed.promptVersion,
        updatedAt: clock.now(),
        completedAt: clock.now(),
      })
      .where(eq(evaluations.id, evaluationId));
    if (relied.length > 0) {
      await tx.insert(evidence).values(
        relied.map(({ id, candidate }, position) => ({
          id: randomUUID(),
          userId,
          evaluationId,
          position,
          provider: candidate.provider,
          providerId: candidate.providerId,
          title: candidate.title,
          authors: candidate.authors,
          year: candidate.year,
          venue: candidate.venue,
          url: candidate.url,
          excerpt: excerpt(candidate.abstract, DISPLAY_EXCERPT_LENGTH),
          stance:
            verdict === "mixed"
              ? supporting.includes(id)
                ? ("supports" as const)
                : contradicting.includes(id)
                  ? ("contradicts" as const)
                  : null
              : null,
          retrievedAt,
        }))
      );
    }
  });
  log.info("evaluation.completed", {
    verdict,
    candidates: candidates.length,
    relied: relied.length,
    providers: providerCounts(candidates),
  });
  return null;
}

type EvaluationStatus = (typeof STEP_STATUSES)[number];

export type EvaluationState = {
  id: string;
  claimId: string;
  status: EvaluationStatus;
  /** Shown for failed or skipped Evaluations, and for ones paused by the global cap. */
  reason: WorkReason | null;
  verdict: Verdict | null;
};

function visibleReason(status: EvaluationStatus, reason: string | null): WorkReason | null {
  const shown =
    status === "failed" ||
    status === "skipped" ||
    (status === "pending" && reason === "global_cap_reached");
  return shown ? (reason as WorkReason | null) : null;
}

/** The newest Evaluation of each of the user's Claims given, by Claim id. */
export async function latestEvaluations(
  { db }: { db: Database },
  userId: string,
  claimIds: string[]
): Promise<Map<string, EvaluationState>> {
  const latest = new Map<string, EvaluationState>();
  if (claimIds.length === 0) return latest;
  const rows = await db
    .select({
      id: evaluations.id,
      claimId: evaluations.claimId,
      status: evaluations.status,
      reason: evaluations.reason,
      verdict: evaluations.verdict,
    })
    .from(evaluations)
    .where(and(eq(evaluations.userId, userId), inArray(evaluations.claimId, claimIds)))
    .orderBy(desc(evaluations.createdAt), desc(evaluations.id));
  for (const row of rows) {
    if (!latest.has(row.claimId))
      latest.set(row.claimId, { ...row, reason: visibleReason(row.status, row.reason) });
  }
  return latest;
}

export type Evidence = {
  id: string;
  provider: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  url: string;
  excerpt: string;
  stance: "supports" | "contradicts" | null;
};

export type Evaluation = EvaluationState & {
  explanation: string | null;
  createdAt: Date;
  completedAt: Date | null;
  /** When the candidates were retrieved; null when nothing was relied on. */
  retrievedAt: Date | null;
  evidence: Evidence[];
};

/** The newest Evaluation of one of the user's Claims, with its Evidence; null if there is none. */
/** Every Evaluation of one of the user's Claims, newest first, with its Evidence. */
async function loadEvaluations(
  db: Database,
  userId: string,
  claimId: string
): Promise<Evaluation[]> {
  const rows = await db
    .select()
    .from(evaluations)
    .where(and(eq(evaluations.userId, userId), eq(evaluations.claimId, claimId)))
    .orderBy(desc(evaluations.createdAt), desc(evaluations.id));
  if (rows.length === 0) return [];
  const items = await db
    .select()
    .from(evidence)
    .where(
      and(
        eq(evidence.userId, userId),
        inArray(
          evidence.evaluationId,
          rows.map((row) => row.id)
        )
      )
    )
    .orderBy(asc(evidence.position));
  return rows.map((row) => {
    const own = items.filter((item) => item.evaluationId === row.id);
    return {
      id: row.id,
      claimId: row.claimId,
      status: row.status,
      reason: visibleReason(row.status, row.reason),
      verdict: row.verdict,
      explanation: row.explanation,
      createdAt: row.createdAt,
      completedAt: row.completedAt,
      retrievedAt: own[0]?.retrievedAt ?? null,
      evidence: own.map((item) => ({
        id: item.id,
        provider: item.provider,
        title: item.title,
        authors: item.authors,
        year: item.year,
        venue: item.venue,
        url: item.url,
        excerpt: item.excerpt,
        stance: item.stance,
      })),
    };
  });
}

/** The newest Evaluation of one of the user's Claims, with its Evidence; null if there is none. */
export async function getLatestEvaluation(
  { db }: { db: Database },
  userId: string,
  claimId: string
): Promise<Evaluation | null> {
  return (await loadEvaluations(db, userId, claimId))[0] ?? null;
}

export type EvaluationHistory = {
  /** The latest completed Evaluation: what is shown by default (P23). */
  shown: Evaluation | null;
  /**
   * The newest attempt when it has not completed (waiting, running, failed or
   * skipped) and is newer than `shown`. It never hides `shown`.
   */
  current: Evaluation | null;
  /** Every other Evaluation, newest first: the dated history. */
  earlier: Evaluation[];
};

/** A Claim's Evaluations arranged for the Claim screen (UX spec §3.7). */
export async function getEvaluationHistory(
  { db }: { db: Database },
  userId: string,
  claimId: string
): Promise<EvaluationHistory> {
  const all = await loadEvaluations(db, userId, claimId);
  const shown = all.find((evaluation) => evaluation.status === "completed") ?? null;
  const newest = all[0] ?? null;
  const current = newest && newest.status !== "completed" ? newest : null;
  const earlier = all.filter((evaluation) => evaluation !== shown && evaluation !== current);
  return { shown, current, earlier };
}

/** The latest completed Verdict of each of the user's Claims given, by Claim id. */
export async function latestVerdicts(
  { db }: { db: Database },
  userId: string,
  claimIds: string[]
): Promise<Map<string, { verdict: Verdict; completedAt: Date | null }>> {
  const verdicts = new Map<string, { verdict: Verdict; completedAt: Date | null }>();
  if (claimIds.length === 0) return verdicts;
  const rows = await db
    .select({
      claimId: evaluations.claimId,
      verdict: evaluations.verdict,
      completedAt: evaluations.completedAt,
    })
    .from(evaluations)
    .where(
      and(
        eq(evaluations.userId, userId),
        inArray(evaluations.claimId, claimIds),
        eq(evaluations.status, "completed")
      )
    )
    .orderBy(desc(evaluations.createdAt), desc(evaluations.id));
  for (const row of rows) {
    if (row.verdict && !verdicts.has(row.claimId))
      verdicts.set(row.claimId, { verdict: row.verdict, completedAt: row.completedAt });
  }
  return verdicts;
}

/**
 * Appends a new pending Evaluation to one of the user's Claims (P23): earlier
 * ones are never changed. Refused while one is already waiting or running.
 * The caller checks the Claim is the user's and queues the returned id.
 */
export async function requestEvaluation(
  { db, clock }: { db: Database; clock: { now(): Date } },
  userId: string,
  claimId: string
): Promise<{ ok: true; evaluationId: string } | { ok: false; reason: "in_progress" }> {
  const [newest] = await db
    .select({ status: evaluations.status })
    .from(evaluations)
    .where(and(eq(evaluations.userId, userId), eq(evaluations.claimId, claimId)))
    .orderBy(desc(evaluations.createdAt), desc(evaluations.id))
    .limit(1);
  if (newest?.status === "pending" || newest?.status === "running")
    return { ok: false, reason: "in_progress" };
  const [evaluationId = ""] = await createEvaluations(db, userId, [claimId], clock.now());
  return { ok: true, evaluationId };
}

/**
 * Resets the newest Evaluation of each given Claim that failed or was skipped,
 * and returns their ids to queue. Completed Evaluations are left alone.
 */
export async function retryEvaluations(
  { db, clock }: { db: Database; clock: { now(): Date } },
  userId: string,
  claimIds: string[]
): Promise<string[]> {
  const latest = await latestEvaluations({ db }, userId, claimIds);
  const ids = [...latest.values()]
    .filter((evaluation) => evaluation.status === "failed" || evaluation.status === "skipped")
    .map((evaluation) => evaluation.id);
  if (ids.length === 0) return [];
  const now = clock.now();
  await db
    .update(evaluations)
    .set({ status: "pending", reason: null, retries: 0, nextAttemptAt: now, updatedAt: now })
    .where(and(eq(evaluations.userId, userId), inArray(evaluations.id, ids)));
  return ids;
}

/**
 * Recovers Evaluations whose job was lost, as the processing sweep does for
 * steps. Returns the ids to queue.
 */
export async function sweepEvaluations({
  db,
  clock,
}: {
  db: Database;
  clock: { now(): Date };
}): Promise<string[]> {
  const now = clock.now().getTime();
  const recovered = await db
    .update(evaluations)
    .set({ status: "pending", nextAttemptAt: new Date(now), updatedAt: new Date(now) })
    .where(
      and(
        eq(evaluations.status, "running"),
        lt(evaluations.updatedAt, new Date(now - STUCK_AFTER_MS))
      )
    )
    .returning({ id: evaluations.id });
  const lost = await db
    .select({ id: evaluations.id })
    .from(evaluations)
    .where(
      and(
        eq(evaluations.status, "pending"),
        lt(evaluations.nextAttemptAt, new Date(now - LOST_JOB_AFTER_MS))
      )
    )
    .limit(500);
  return [...recovered, ...lost].map((row) => row.id);
}

/**
 * The user's Claims whose latest completed Evaluation has this Verdict (the
 * Search Verdict filter, M1 spec "Search"). Library maps them to Discoveries.
 */
export async function claimIdsWithVerdict(
  { db }: { db: Database },
  userId: string,
  verdict: Verdict
): Promise<string[]> {
  const latest = await db
    .selectDistinctOn([evaluations.claimId], {
      claimId: evaluations.claimId,
      verdict: evaluations.verdict,
    })
    .from(evaluations)
    .where(and(eq(evaluations.userId, userId), eq(evaluations.status, "completed")))
    .orderBy(evaluations.claimId, desc(evaluations.createdAt), desc(evaluations.id));
  return latest.filter((row) => row.verdict === verdict).map((row) => row.claimId);
}
