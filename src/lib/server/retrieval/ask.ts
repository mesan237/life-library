// Retrieval module: Ask My Library (M3 ticket 04; P52, P61; M3 spec, "Ask My
// Library"). A question finds the user's 8 best Discoveries, and the AI answers
// from them only, citing them. Run in the worker like a processing step.
// Re-exported from ./index.
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, lt, lte, notInArray } from "drizzle-orm";
import { getSettings } from "../account";
import { askLibrary, MARKER, runTask, type AskDiscovery, type GatewayDependencies } from "../ai";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { libraryQuestions } from "../db/schema";
import { latestVerdicts } from "../evaluation";
import { getDiscovery } from "../library";
import { log } from "../log";
import {
  afterFailure,
  EARLY_TOLERANCE_MS,
  LOST_JOB_AFTER_MS,
  STUCK_AFTER_MS,
  type WorkReason,
} from "../processing/lifecycle";
import { rankDiscoveries, type QueryEmbedder } from "./search";

export const QUESTION_LIMITS = {
  /** Characters in a question (P61). */
  length: 500,
  /** Questions kept per user (P61). */
  kept: 20,
  /** Discoveries sent with a question (P61). */
  discoveries: 8,
  /** Characters of each Discovery's text sent (AI spec §3.10). */
  text: 1_500,
} as const;

/** The Answer when no Discovery matches: no AI call, no cost (spec decision 6). */
export const NOTHING_FOUND = "Nothing in your library matches this question yet.";

/** Sends "answer this question" jobs; the processing queue in production. */
export type QuestionQueue = {
  send(id: string, options?: { kind?: "question" }): Promise<void>;
};

export type LibraryQuestion = {
  id: string;
  question: string;
  status: "pending" | "running" | "completed" | "failed" | "skipped";
  /** Why it failed or was skipped, or that the global cap paused it. */
  reason: WorkReason | null;
  /** Its citation markers are [1], [2]… in the order of `citedIds`. */
  answer: string | null;
  citedIds: string[];
  covered: boolean | null;
  createdAt: Date;
};

type AskDependencies = { db: Database; clock: Clock; queue?: QuestionQueue | undefined };

/**
 * Asks a question (story 10): stores it and queues its job. Keeps the user's
 * 20 latest questions, so asking a 21st deletes the oldest.
 */
export async function askQuestion(
  { db, clock, queue }: AskDependencies,
  userId: string,
  text: string
): Promise<
  { ok: true; questionId: string } | { ok: false; reason: "question_empty" | "question_too_long" }
> {
  const question = text.normalize("NFC").trim().replace(/\s+/g, " ");
  if (!question) return { ok: false, reason: "question_empty" };
  if (Array.from(question).length > QUESTION_LIMITS.length)
    return { ok: false, reason: "question_too_long" };
  const id = randomUUID();
  const now = clock.now();
  await db.transaction(async (tx) => {
    await tx
      .insert(libraryQuestions)
      .values({ id, userId, question, nextAttemptAt: now, createdAt: now, updatedAt: now });
    const kept = await tx
      .select({ id: libraryQuestions.id })
      .from(libraryQuestions)
      .where(eq(libraryQuestions.userId, userId))
      .orderBy(desc(libraryQuestions.createdAt), desc(libraryQuestions.id))
      .limit(QUESTION_LIMITS.kept);
    await tx.delete(libraryQuestions).where(
      and(
        eq(libraryQuestions.userId, userId),
        notInArray(
          libraryQuestions.id,
          kept.map((row) => row.id)
        )
      )
    );
  });
  await queue?.send(id, { kind: "question" });
  return { ok: true, questionId: id };
}

const columns = {
  id: libraryQuestions.id,
  question: libraryQuestions.question,
  status: libraryQuestions.status,
  reason: libraryQuestions.reason,
  answer: libraryQuestions.answer,
  citedIds: libraryQuestions.citedIds,
  covered: libraryQuestions.covered,
  createdAt: libraryQuestions.createdAt,
};

function toQuestion(row: {
  id: string;
  question: string;
  status: LibraryQuestion["status"];
  reason: string | null;
  answer: string | null;
  citedIds: string[] | null;
  covered: boolean | null;
  createdAt: Date;
}): LibraryQuestion {
  return {
    ...row,
    reason:
      row.status === "failed" ||
      row.status === "skipped" ||
      (row.status === "pending" && row.reason === "global_cap_reached")
        ? (row.reason as WorkReason | null)
        : null,
    citedIds: row.citedIds ?? [],
  };
}

/** The user's kept questions, newest first. */
export async function listQuestions(
  { db }: { db: Database },
  userId: string
): Promise<LibraryQuestion[]> {
  const rows = await db
    .select(columns)
    .from(libraryQuestions)
    .where(eq(libraryQuestions.userId, userId))
    .orderBy(desc(libraryQuestions.createdAt), desc(libraryQuestions.id))
    .limit(QUESTION_LIMITS.kept);
  return rows.map(toQuestion);
}

/** One of the user's questions, or null. */
export async function getQuestion(
  { db }: { db: Database },
  userId: string,
  questionId: string
): Promise<LibraryQuestion | null> {
  const [row] = await db
    .select(columns)
    .from(libraryQuestions)
    .where(and(eq(libraryQuestions.userId, userId), eq(libraryQuestions.id, questionId)));
  return row ? toQuestion(row) : null;
}

/** Deletes one of the user's questions and its Answer. False if it isn't theirs. */
export async function deleteQuestion(
  { db }: { db: Database },
  userId: string,
  questionId: string
): Promise<boolean> {
  const deleted = await db
    .delete(libraryQuestions)
    .where(and(eq(libraryQuestions.userId, userId), eq(libraryQuestions.id, questionId)))
    .returning({ id: libraryQuestions.id });
  return deleted.length > 0;
}

/** Deletes all the user's questions and Answers; returns how many. */
export async function deleteAllQuestions(
  { db }: { db: Database },
  userId: string
): Promise<number> {
  const deleted = await db
    .delete(libraryQuestions)
    .where(eq(libraryQuestions.userId, userId))
    .returning({ id: libraryQuestions.id });
  return deleted.length;
}

/** Puts one of the user's failed or skipped questions back to pending and queues it. */
export async function retryQuestion(
  { db, clock, queue }: AskDependencies,
  userId: string,
  questionId: string
): Promise<boolean> {
  const now = clock.now();
  const [reset] = await db
    .update(libraryQuestions)
    .set({ status: "pending", reason: null, retries: 0, nextAttemptAt: now, updatedAt: now })
    .where(
      and(
        eq(libraryQuestions.userId, userId),
        eq(libraryQuestions.id, questionId),
        inArray(libraryQuestions.status, ["failed", "skipped"])
      )
    )
    .returning({ id: libraryQuestions.id });
  if (!reset) return false;
  await queue?.send(reset.id, { kind: "question" });
  return true;
}

/** The Discoveries sent with a question, with local ids d1…d8, and the map back. */
async function discoveriesFor(
  db: Database,
  userId: string,
  ids: string[]
): Promise<{ sent: AskDiscovery[]; localIds: Map<string, string> }> {
  const found = (await Promise.all(ids.map((id) => getDiscovery({ db }, userId, id)))).filter(
    (discovery) => discovery !== null
  );
  const verdicts = await latestVerdicts(
    { db },
    userId,
    found.flatMap((discovery) => discovery.claims.map((claim) => claim.id))
  );
  const localIds = new Map<string, string>();
  const sent = found.map((discovery, index): AskDiscovery => {
    const id = `d${String(index + 1)}`;
    localIds.set(id, discovery.id);
    return {
      id,
      text: Array.from(discovery.text).slice(0, QUESTION_LIMITS.text).join(""),
      summary: discovery.summary,
      claims: discovery.claims.map((claim) => ({
        text: claim.text,
        riskLevel: claim.riskLevel,
        verdict: verdicts.get(claim.id)?.verdict ?? null,
      })),
    };
  });
  return { sent, localIds };
}

/**
 * Runs one question: claims it, finds the user's 8 best Discoveries for it, and
 * asks the AI for an Answer from them only. With none found, it answers so
 * without a call. Returns the delay before an automatic retry when one was
 * scheduled, so the caller can queue it.
 */
export async function runQuestion(
  deps: GatewayDependencies & { embedQuery: QueryEmbedder | null },
  questionId: string
): Promise<{ retryInSeconds: number } | null> {
  const { db, clock } = deps;
  const now = clock.now();
  const [claimed] = await db
    .update(libraryQuestions)
    .set({ status: "running", updatedAt: now })
    .where(
      and(
        eq(libraryQuestions.id, questionId),
        eq(libraryQuestions.status, "pending"),
        lte(libraryQuestions.nextAttemptAt, new Date(now.getTime() + EARLY_TOLERANCE_MS))
      )
    )
    .returning({
      userId: libraryQuestions.userId,
      question: libraryQuestions.question,
      retries: libraryQuestions.retries,
    });
  if (!claimed) return null; // Already handled, not due yet, or deleted.
  const stillRunning = and(
    eq(libraryQuestions.id, questionId),
    eq(libraryQuestions.status, "running")
  );
  const complete = async (
    answer: string,
    citedIds: string[],
    covered: boolean,
    prompt: string | null
  ) =>
    db
      .update(libraryQuestions)
      .set({
        status: "completed",
        reason: null,
        answer,
        citedIds,
        covered,
        promptVersion: prompt,
        updatedAt: clock.now(),
      })
      .where(stillRunning);

  const ranked = await rankDiscoveries(
    { db, embedQuery: deps.embedQuery },
    claimed.userId,
    claimed.question,
    { anyWord: true }
  );
  const { sent, localIds } = await discoveriesFor(
    db,
    claimed.userId,
    ranked.ids.slice(0, QUESTION_LIMITS.discoveries)
  );
  if (sent.length === 0) {
    await complete(NOTHING_FOUND, [], false, null);
    log.info("retrieval.question_answered", { questionId, sent: 0, called: false });
    return null;
  }

  const settings = await getSettings(db, claimed.userId);
  if (!settings) return null;
  const result = await runTask(
    deps,
    askLibrary,
    { question: claimed.question, discoveries: sent },
    { id: claimed.userId, ...settings }
  );
  if (result.ok) {
    // Number the markers in citation order, and keep the stored ids.
    const cited = result.value.cited;
    const answer = result.value.answer.replace(
      MARKER,
      (_, id: string) => `[${String(cited.indexOf(id) + 1)}]`
    );
    await complete(
      answer,
      cited.map((id) => localIds.get(id) ?? id),
      result.value.covered,
      result.promptVersion
    );
    log.info("retrieval.question_answered", { questionId, sent: sent.length, cited: cited.length });
    return null;
  }

  const next = afterFailure(result.reason, claimed.retries, clock.now());
  const updated = await db
    .update(libraryQuestions)
    .set({
      status: next.set.status,
      reason: next.set.reason,
      ...(next.set.retries === undefined ? {} : { retries: next.set.retries }),
      ...(next.set.nextAttemptAt ? { nextAttemptAt: next.set.nextAttemptAt } : {}),
      updatedAt: next.set.updatedAt,
    })
    .where(stillRunning)
    .returning({ id: libraryQuestions.id });
  log.warn("retrieval.question_attempt_failed", {
    questionId,
    status: next.set.status,
    reason: result.reason,
    retries: claimed.retries,
  });
  if (updated.length === 0) return null;
  return next.retryInSeconds === null ? null : { retryInSeconds: next.retryInSeconds };
}

/** Recovers questions whose job was lost, as the processing sweep does for steps. */
export async function sweepQuestions({ db, clock }: { db: Database; clock: Clock }) {
  const now = clock.now().getTime();
  const recovered = await db
    .update(libraryQuestions)
    .set({ status: "pending", nextAttemptAt: new Date(now), updatedAt: new Date(now) })
    .where(
      and(
        eq(libraryQuestions.status, "running"),
        lt(libraryQuestions.updatedAt, new Date(now - STUCK_AFTER_MS))
      )
    )
    .returning({ id: libraryQuestions.id });
  const lost = await db
    .select({ id: libraryQuestions.id })
    .from(libraryQuestions)
    .where(
      and(
        eq(libraryQuestions.status, "pending"),
        lt(libraryQuestions.nextAttemptAt, new Date(now - LOST_JOB_AFTER_MS))
      )
    )
    .limit(500);
  return [...recovered, ...lost].map((row) => row.id);
}

export type AnswerSource =
  | {
      id: string;
      text: string;
      claims: Array<{ riskLevel: "low" | "elevated" | "high"; verdict: string | null }>;
    }
  | { id: string; deleted: true };

/** The Discoveries an Answer cites, in citation order; a deleted one is marked (UX spec §8.2). */
export async function answerSources(
  { db }: { db: Database },
  userId: string,
  citedIds: string[]
): Promise<AnswerSource[]> {
  const found = await Promise.all(citedIds.map((id) => getDiscovery({ db }, userId, id)));
  const verdicts = await latestVerdicts(
    { db },
    userId,
    found.flatMap((discovery) => discovery?.claims.map((claim) => claim.id) ?? [])
  );
  return citedIds.map((id, index): AnswerSource => {
    const discovery = found[index];
    if (!discovery) return { id, deleted: true };
    return {
      id,
      text: discovery.text,
      claims: discovery.claims.map((claim) => ({
        riskLevel: claim.riskLevel,
        verdict: verdicts.get(claim.id)?.verdict ?? null,
      })),
    };
  });
}
