// A library touching every kind of record a user can own, for tests that need
// all of it (export, account purge). `marker` appears in its texts, ids aside,
// so tests can look for it. Needs the Library hooks wired to Processing.
import { randomUUID } from "node:crypto";
import {
  accounts,
  aiUsage,
  discoveryEmbeddings,
  libraryQuestions,
  evaluations,
  evidence,
  practiceSuggestionSets,
  pushSubscriptions,
  sessions,
} from "../db/schema";
import {
  addNote,
  addTags,
  captureText,
  captureUrl,
  saveClaims,
  type LibraryDependencies,
} from "../library";
import {
  adoptPractice,
  createPractice,
  createRoutine,
  setHabitDone,
  setRoutine,
} from "../practice";
import type { FakeClock } from "./fake-clock";

export async function seedLibrary(
  { library, clock }: { library: LibraryDependencies; clock: FakeClock },
  userId: string,
  marker: string
) {
  const db = library.db;
  const captured = await captureText(library, userId, {
    text: `${marker} Morning light helps me wake up.`,
    note: `${marker} note at capture`,
    idempotencyKey: randomUUID(),
    source: { name: `${marker} Grandma`, kind: "person", url: "" },
  });
  if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
  const discoveryId = captured.discoveryId;
  clock.advance(60_000);
  await addNote(library, userId, discoveryId, `${marker} second note`);
  await addTags(library, userId, discoveryId, `${marker}-sleep, habits`);
  const [claimId] =
    (await saveClaims(library, userId, discoveryId, {
      language: "en",
      claims: [
        { text: `${marker} Morning light advances the body clock.`, riskLevel: "low" },
        { text: `${marker} It replaces sleep.`, riskLevel: "elevated" },
      ],
    })) ?? [];
  const evaluationId = randomUUID();
  await db.insert(evaluations).values({
    id: evaluationId,
    userId,
    claimId: claimId ?? "",
    status: "completed",
    verdict: "some_support",
    explanation: `${marker} explanation`,
    queries: ["morning light circadian"],
    model: "anthropic:claude-haiku-5-5",
    nextAttemptAt: clock.now(),
    createdAt: clock.now(),
    updatedAt: clock.now(),
    completedAt: clock.now(),
  });
  await db.insert(evidence).values({
    id: randomUUID(),
    userId,
    evaluationId,
    position: 0,
    provider: "openalex",
    providerId: `W${marker}`,
    title: `${marker} Light and the circadian clock`,
    authors: ["A. Author"],
    year: 2020,
    venue: "Journal",
    url: "https://example.org/paper",
    excerpt: "Bright light in the morning…",
    retrievedAt: clock.now(),
  });
  clock.advance(60_000);
  const url = await captureUrl(library, userId, {
    url: `https://example.org/${marker.toLowerCase()}/article`,
    note: "",
    transcript: "",
    idempotencyKey: randomUUID(),
  });
  if (!url.ok) throw new Error("URL capture failed");
  const usage = (createdAt: string, costUsd: number) => ({
    id: randomUUID(),
    userId,
    task: "summarize",
    model: "anthropic:claude-haiku-5-5",
    inputTokens: 100,
    outputTokens: 20,
    costUsd,
    outcome: "ok",
    createdAt: new Date(createdAt),
  });
  await db
    .insert(aiUsage)
    .values([
      usage("2026-11-30T23:00:00Z", 0.001),
      usage("2026-12-01T00:30:00Z", 0.002),
      usage("2026-12-10T10:00:00Z", 0.003),
    ]);
  // Secrets that must never be exported.
  await db.insert(accounts).values({
    id: randomUUID(),
    userId,
    accountId: userId,
    providerId: "credential",
    password: `${marker}-PASSWORD-HASH`,
    accessToken: `${marker}-ACCESS-TOKEN`,
  });
  await db.insert(discoveryEmbeddings).values({
    discoveryId,
    userId,
    embedding: Array.from({ length: 384 }, (_, index) => (index === 0 ? 1 : 0)),
    textHash: `${marker}-hash`,
    model: "test",
    updatedAt: clock.now(),
  });
  await db.insert(libraryQuestions).values({
    id: randomUUID(),
    userId,
    question: `${marker} what helps sleep?`,
    status: "completed",
    answer: `${marker} An Answer [1]`,
    citedIds: [discoveryId],
    covered: true,
    createdAt: clock.now(),
    updatedAt: clock.now(),
  });
  await db.insert(practiceSuggestionSets).values({
    id: randomUUID(),
    userId,
    discoveryId,
    status: "completed",
    suggestions: [
      {
        title: `${marker} Walk outside`,
        kind: "habit",
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        why: `${marker} why`,
        claimIds: [],
      },
    ],
    createdAt: clock.now(),
    updatedAt: clock.now(),
  });
  await db.insert(pushSubscriptions).values({
    id: randomUUID(),
    userId,
    endpoint: `https://push.example/${marker}`,
    p256dh: `${marker}-PUSH-KEY`,
    auth: `${marker}-PUSH-KEY-AUTH`,
    createdAt: clock.now(),
  });
  await db.insert(sessions).values({
    id: randomUUID(),
    userId,
    token: `${marker}-SESSION-TOKEN`,
    expiresAt: new Date("2027-01-10T00:00:00Z"),
  });
  const practice = await createPractice({ db, clock }, userId, {
    kind: "habit",
    title: `${marker} Go outside after waking`,
    why: `${marker} why`,
    weekdays: [1, 2, 3, 4, 5],
    discoveryId,
  });
  if (!practice.ok) throw new Error(practice.reason);
  const adopted = await adoptPractice({ db, clock }, userId, practice.practiceId, {
    acknowledgedElevated: true,
    acknowledgedNotSupported: true,
  });
  if (!adopted.ok || !adopted.experiment) throw new Error("not adopted");
  const marked = await setHabitDone(
    { db, clock },
    userId,
    practice.practiceId,
    adopted.experiment.startDate,
    true
  );
  if (!marked.ok) throw new Error(marked.reason);
  const routine = await createRoutine({ db, clock }, userId, `${marker} Mornings`);
  if (!routine.ok) throw new Error(routine.reason);
  await setRoutine({ db, clock }, userId, practice.practiceId, routine.routineId);
  return { discoveryId, sourceId: url.sourceId, practiceId: practice.practiceId };
}
