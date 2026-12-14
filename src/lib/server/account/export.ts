// Data export (ticket 21, story 72, P10): one JSON document with every record
// the user owns, so they can keep it or leave. Columns are listed one by one,
// so a secret or an internal column never reaches the file by accident.
// Excluded on purpose: password hashes and OAuth tokens (accounts), sessions,
// verification codes, invitation codes, and internal columns (the search
// document, idempotency keys, retry counters and scheduling times).
import { asc, eq, sql } from "drizzle-orm";
import type { Database } from "../db";
import {
  accountDeletions,
  accounts,
  aiUsage,
  captures,
  categories,
  claims,
  completions,
  discoveries,
  discoveryTags,
  evaluations,
  evidence,
  experiments,
  extractionRuns,
  libraryQuestions,
  notes,
  practices,
  practiceSchedules,
  practiceSuggestionSets,
  processingSteps,
  pushSubscriptions,
  routines,
  sources,
  tags,
  users,
} from "../db/schema";

export const EXPORT_FORMAT = "life-library-export";
export const EXPORT_FORMAT_VERSION = 1;

/** Tables with a user id that the export leaves out, and why. Checked by the tests. */
export const EXPORT_EXCLUDED_TABLES = {
  sessions: "sign-in session tokens",
  accounts: "password hashes and OAuth tokens (only the sign-in methods are exported)",
  discovery_embeddings:
    "embeddings, derived from Discovery text already in the export, so they can be recomputed (M3 spec decision 7)",
} as const;

export async function exportUserData(db: Database, userId: string, now: Date) {
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      createdAt: users.createdAt,
      disclosureAcceptedAt: users.disclosureAcceptedAt,
      aiEnabled: users.aiEnabled,
      preferredLanguage: users.preferredLanguage,
      timeZone: users.timeZone,
      experimentLimit: users.experimentLimit,
      reminderTime: users.reminderTime,
    })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) return null;

  const [
    deletion,
    signInMethods,
    captureRows,
    sourceRows,
    categoryRows,
    tagRows,
    discoveryRows,
    tagLinks,
    noteRows,
    claimRows,
    stepRows,
    runRows,
    evaluationRows,
    evidenceRows,
    usageRows,
    practiceRows,
    scheduleRows,
    experimentRows,
    completionRows,
    routineRows,
    subscriptionRows,
    suggestionRows,
    questionRows,
  ] = await Promise.all([
    db
      .select({
        requestedAt: accountDeletions.requestedAt,
        scheduledFor: accountDeletions.scheduledFor,
        cancelledAt: accountDeletions.cancelledAt,
      })
      .from(accountDeletions)
      .where(eq(accountDeletions.userId, userId)),
    db
      .select({ provider: accounts.providerId, createdAt: accounts.createdAt })
      .from(accounts)
      .where(eq(accounts.userId, userId))
      .orderBy(asc(accounts.createdAt)),
    db
      .select({
        id: captures.id,
        kind: captures.kind,
        text: captures.text,
        url: captures.url,
        note: captures.note,
        transcript: captures.transcript,
        sourceId: captures.sourceId,
        createdAt: captures.createdAt,
      })
      .from(captures)
      .where(eq(captures.userId, userId))
      .orderBy(asc(captures.createdAt), asc(captures.id)),
    db
      .select({
        id: sources.id,
        kind: sources.kind,
        name: sources.name,
        url: sources.url,
        author: sources.author,
        createdAt: sources.createdAt,
      })
      .from(sources)
      .where(eq(sources.userId, userId))
      .orderBy(asc(sources.createdAt), asc(sources.id)),
    db
      .select({
        id: categories.id,
        name: categories.name,
        isUncategorized: categories.isUncategorized,
        createdAt: categories.createdAt,
      })
      .from(categories)
      .where(eq(categories.userId, userId))
      .orderBy(asc(categories.name)),
    db
      .select({ id: tags.id, name: tags.name, createdAt: tags.createdAt })
      .from(tags)
      .where(eq(tags.userId, userId))
      .orderBy(asc(tags.name)),
    db
      .select({
        id: discoveries.id,
        captureId: discoveries.captureId,
        sourceId: discoveries.sourceId,
        categoryId: discoveries.categoryId,
        categoryChosenByUser: discoveries.categoryChosenByUser,
        aiText: discoveries.aiText,
        summary: discoveries.summary,
        language: discoveries.language,
        reviewStatus: discoveries.reviewStatus,
        createdAt: discoveries.createdAt,
      })
      .from(discoveries)
      .where(eq(discoveries.userId, userId))
      .orderBy(asc(discoveries.createdAt), asc(discoveries.id)),
    db
      .select({ discoveryId: discoveryTags.discoveryId, tagId: discoveryTags.tagId })
      .from(discoveryTags)
      .where(eq(discoveryTags.userId, userId)),
    db
      .select({
        id: notes.id,
        discoveryId: notes.discoveryId,
        text: notes.text,
        createdAt: notes.createdAt,
        updatedAt: notes.updatedAt,
      })
      .from(notes)
      .where(eq(notes.userId, userId))
      .orderBy(asc(notes.createdAt), asc(notes.id)),
    db
      .select({
        id: claims.id,
        discoveryId: claims.discoveryId,
        position: claims.position,
        text: claims.text,
        riskLevel: claims.riskLevel,
        createdAt: claims.createdAt,
      })
      .from(claims)
      .where(eq(claims.userId, userId))
      .orderBy(asc(claims.discoveryId), asc(claims.position)),
    db
      .select({
        id: processingSteps.id,
        discoveryId: processingSteps.discoveryId,
        kind: processingSteps.kind,
        status: processingSteps.status,
        reason: processingSteps.reason,
        createdAt: processingSteps.createdAt,
        updatedAt: processingSteps.updatedAt,
      })
      .from(processingSteps)
      .where(eq(processingSteps.userId, userId))
      .orderBy(asc(processingSteps.createdAt), asc(processingSteps.id)),
    db
      .select({
        id: extractionRuns.id,
        captureId: extractionRuns.captureId,
        sourceId: extractionRuns.sourceId,
        kind: extractionRuns.kind,
        status: extractionRuns.status,
        reason: extractionRuns.reason,
        truncated: extractionRuns.truncated,
        discoveryCount: extractionRuns.discoveryCount,
        createdAt: extractionRuns.createdAt,
        updatedAt: extractionRuns.updatedAt,
      })
      .from(extractionRuns)
      .where(eq(extractionRuns.userId, userId))
      .orderBy(asc(extractionRuns.createdAt), asc(extractionRuns.id)),
    db
      .select({
        id: evaluations.id,
        claimId: evaluations.claimId,
        status: evaluations.status,
        reason: evaluations.reason,
        verdict: evaluations.verdict,
        explanation: evaluations.explanation,
        queries: evaluations.queries,
        model: evaluations.model,
        createdAt: evaluations.createdAt,
        completedAt: evaluations.completedAt,
      })
      .from(evaluations)
      .where(eq(evaluations.userId, userId))
      .orderBy(asc(evaluations.createdAt), asc(evaluations.id)),
    db
      .select({
        id: evidence.id,
        evaluationId: evidence.evaluationId,
        position: evidence.position,
        provider: evidence.provider,
        providerId: evidence.providerId,
        title: evidence.title,
        authors: evidence.authors,
        year: evidence.year,
        venue: evidence.venue,
        url: evidence.url,
        excerpt: evidence.excerpt,
        stance: evidence.stance,
        retrievedAt: evidence.retrievedAt,
      })
      .from(evidence)
      .where(eq(evidence.userId, userId))
      .orderBy(asc(evidence.evaluationId), asc(evidence.position)),
    // Totals per calendar month (UTC), as the quota is counted.
    db
      .select({
        month: sql<string>`to_char(${aiUsage.createdAt} at time zone 'UTC', 'YYYY-MM')`,
        calls: sql<number>`count(*)::int`,
        inputTokens: sql<number>`sum(${aiUsage.inputTokens})::int`,
        outputTokens: sql<number>`sum(${aiUsage.outputTokens})::int`,
        costUsd: sql<string>`sum(${aiUsage.costUsd})::text`,
      })
      .from(aiUsage)
      .where(eq(aiUsage.userId, userId))
      .groupBy(sql`1`)
      .orderBy(sql`1`),
    db
      .select({
        id: practices.id,
        discoveryId: practices.discoveryId,
        madeFromDiscovery: practices.madeFromDiscovery,
        kind: practices.kind,
        title: practices.title,
        why: practices.why,
        state: practices.state,
        riskCheckStatus: practices.riskCheckStatus,
        riskCheckLevel: practices.riskCheckLevel,
        routineId: practices.routineId,
        routinePosition: practices.routinePosition,
        createdAt: practices.createdAt,
        updatedAt: practices.updatedAt,
      })
      .from(practices)
      .where(eq(practices.userId, userId))
      .orderBy(asc(practices.createdAt), asc(practices.id)),
    db
      .select({
        practiceId: practiceSchedules.practiceId,
        weekdays: practiceSchedules.weekdays,
        validFrom: practiceSchedules.validFrom,
      })
      .from(practiceSchedules)
      .where(eq(practiceSchedules.userId, userId))
      .orderBy(asc(practiceSchedules.practiceId), asc(practiceSchedules.validFrom)),
    db
      .select({
        id: experiments.id,
        practiceId: experiments.practiceId,
        startDate: experiments.startDate,
        endDate: experiments.endDate,
        outcome: experiments.outcome,
        reviewNote: experiments.reviewNote,
        reviewedAt: experiments.reviewedAt,
        waitingForRiskCheck: experiments.waitingForRiskCheck,
        createdAt: experiments.createdAt,
      })
      .from(experiments)
      .where(eq(experiments.userId, userId))
      .orderBy(asc(experiments.createdAt), asc(experiments.id)),
    db
      .select({
        id: completions.id,
        practiceId: completions.practiceId,
        localDate: completions.localDate,
        createdAt: completions.createdAt,
      })
      .from(completions)
      .where(eq(completions.userId, userId))
      .orderBy(asc(completions.practiceId), asc(completions.localDate)),
    db
      .select({
        id: routines.id,
        name: routines.name,
        position: routines.position,
        createdAt: routines.createdAt,
        updatedAt: routines.updatedAt,
      })
      .from(routines)
      .where(eq(routines.userId, userId))
      .orderBy(asc(routines.position), asc(routines.id)),
    db
      .select({ endpoint: pushSubscriptions.endpoint, createdAt: pushSubscriptions.createdAt })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId))
      .orderBy(asc(pushSubscriptions.createdAt)),
    db
      .select({
        discoveryId: practiceSuggestionSets.discoveryId,
        status: practiceSuggestionSets.status,
        reason: practiceSuggestionSets.reason,
        suggestions: practiceSuggestionSets.suggestions,
        promptVersion: practiceSuggestionSets.promptVersion,
        createdAt: practiceSuggestionSets.createdAt,
      })
      .from(practiceSuggestionSets)
      .where(eq(practiceSuggestionSets.userId, userId))
      .orderBy(asc(practiceSuggestionSets.createdAt)),
    db
      .select({
        id: libraryQuestions.id,
        question: libraryQuestions.question,
        status: libraryQuestions.status,
        answer: libraryQuestions.answer,
        citedDiscoveryIds: libraryQuestions.citedIds,
        covered: libraryQuestions.covered,
        createdAt: libraryQuestions.createdAt,
      })
      .from(libraryQuestions)
      .where(eq(libraryQuestions.userId, userId))
      .orderBy(asc(libraryQuestions.createdAt), asc(libraryQuestions.id)),
  ]);

  const schedulesByPractice = new Map<string, Array<{ weekdays: number[]; validFrom: string }>>();
  for (const { practiceId, ...version } of scheduleRows) {
    schedulesByPractice.set(practiceId, [...(schedulesByPractice.get(practiceId) ?? []), version]);
  }

  const tagIdsByDiscovery = new Map<string, string[]>();
  for (const { discoveryId, tagId } of tagLinks) {
    tagIdsByDiscovery.set(discoveryId, [...(tagIdsByDiscovery.get(discoveryId) ?? []), tagId]);
  }

  return {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    account: {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
      disclosureAcceptedAt: user.disclosureAcceptedAt,
      signInMethods,
      /** The latest deletion request, if any (ticket 22). */
      deletion: deletion[0] ?? null,
    },
    settings: {
      aiEnabled: user.aiEnabled,
      preferredLanguage: user.preferredLanguage,
      timeZone: user.timeZone,
      experimentLimit: user.experimentLimit,
      /** Minutes after local midnight, or null when off. */
      reminderTime: user.reminderTime,
    },
    captures: captureRows,
    sources: sourceRows,
    categories: categoryRows,
    tags: tagRows,
    discoveries: discoveryRows.map((discovery) => ({
      ...discovery,
      tagIds: (tagIdsByDiscovery.get(discovery.id) ?? []).sort(),
    })),
    notes: noteRows,
    claims: claimRows,
    processingSteps: stepRows,
    extractionRuns: runRows,
    evaluations: evaluationRows,
    evidence: evidenceRows,
    /** M2: each Habit carries its dated schedule versions (ISO weekdays, 1 = Monday). */
    practices: practiceRows.map((practice) => ({
      ...practice,
      schedules: schedulesByPractice.get(practice.id) ?? [],
    })),
    experiments: experimentRows,
    /** A Habit's local date it was done on, or the day an Action was marked done. */
    completions: completionRows,
    /** Habits name their Routine with routineId and routinePosition. */
    routines: routineRows,
    /** Devices with reminders on: each push service address (their encryption keys are left out). */
    pushSubscriptions: subscriptionRows,
    /** The latest AI Practice suggestions per Discovery (weekdays ISO, null for an Action). */
    practiceSuggestions: suggestionRows,
    /** M3: Ask My Library questions and Answers; [1], [2]… in an Answer are its cited Discoveries, in order. */
    libraryQuestions: questionRows,
    aiUsage: {
      byMonth: usageRows.map((row) => ({ ...row, costUsd: Number(row.costUsd) })),
    },
  };
}

export type UserExport = NonNullable<Awaited<ReturnType<typeof exportUserData>>>;
