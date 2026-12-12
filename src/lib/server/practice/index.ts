// Practice module (M2): Practices and their wording risk check now; Experiments,
// Completions, Routines and suggestions in later tickets.
// Every operation takes the acting user's id and only ever touches that user's rows.
// It reads other modules' data only through their public operations (ARCHITECTURE, principle 1).
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { RiskLevel } from "../ai";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { PRACTICE_KINDS, type PRACTICE_STATES, practiceSchedules, practices } from "../db/schema";
import { ownsDiscovery } from "../library";
import type { WorkReason } from "../processing/lifecycle";
import { freshRiskCheck, type RiskCheck, type RiskCheckQueue } from "./risk";

export * from "./risk";
export * from "./adoption";

export type PracticeDependencies = {
  db: Database;
  clock: Clock;
  /** Where the wording risk check is queued; when absent, the sweep picks it up. */
  queue?: RiskCheckQueue | undefined;
};

export type PracticeKind = (typeof PRACTICE_KINDS)[number];
export type PracticeState = (typeof PRACTICE_STATES)[number];

export const PRACTICE_LIMITS = { titleLength: 120, whyLength: 1_000 } as const;

/** ISO weekdays: 1 Monday … 7 Sunday. */
export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7] as const;

export type PracticeInput = {
  kind: string;
  title: string;
  why?: string | undefined;
  /** ISO weekdays, for a Habit; ignored for an Action. */
  weekdays?: readonly number[] | undefined;
};

export type PracticeFailure =
  "kind_invalid" | "title_empty" | "title_too_long" | "why_too_long" | "schedule_empty";

export type Practice = {
  id: string;
  kind: PracticeKind;
  title: string;
  why: string | null;
  state: PracticeState;
  /** Null for a Practice written on its own, or once its Discovery was deleted. */
  discoveryId: string | null;
  /** True when it was made from a Discovery that has since been deleted. */
  discoveryDeleted: boolean;
  /** A Habit's schedule as it currently stands, sorted; null for an Action. */
  weekdays: number[] | null;
  /** The wording risk check's progress (AI spec §3.9). */
  riskCheck: RiskCheck;
  /** Its result, once completed for the current wording; read through `risksOf`. */
  riskCheckLevel: RiskLevel | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Characters as Postgres counts them (code points), so limits agree with the table's checks. */
const lengthOf = (value: string) => Array.from(value).length;

function tidy(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

const isKind = (value: string): value is PracticeKind =>
  (PRACTICE_KINDS as readonly string[]).includes(value);

type CheckedInput = {
  kind: PracticeKind;
  title: string;
  why: string | null;
  weekdays: number[] | null;
};

/** Checks and tidies what the user typed. The why is kept as written, apart from outer whitespace. */
export function checkPracticeInput(
  input: PracticeInput
): { ok: true; practice: CheckedInput } | { ok: false; reason: PracticeFailure } {
  const kind = input.kind.trim();
  if (!isKind(kind)) return { ok: false, reason: "kind_invalid" };
  const title = tidy(input.title);
  if (!title) return { ok: false, reason: "title_empty" };
  if (lengthOf(title) > PRACTICE_LIMITS.titleLength) return { ok: false, reason: "title_too_long" };
  const why = input.why?.normalize("NFC").trim() ? input.why.normalize("NFC").trim() : null;
  if (why && lengthOf(why) > PRACTICE_LIMITS.whyLength)
    return { ok: false, reason: "why_too_long" };
  let weekdays: number[] | null = null;
  if (kind === "habit") {
    weekdays = [...new Set(input.weekdays ?? [])]
      .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7)
      .sort((a, b) => a - b);
    if (weekdays.length === 0) return { ok: false, reason: "schedule_empty" };
  }
  return { ok: true, practice: { kind, title, why, weekdays } };
}

/**
 * The date a queued Habit's only schedule version is valid from. Its exact value
 * doesn't matter: Completions only exist once a Habit is adopted, and
 * `scheduleOn` falls back to the earliest version for earlier dates.
 */
const today = (clock: Clock) => clock.now().toISOString().slice(0, 10);

export type CreatePracticeInput = PracticeInput & {
  /** The Discovery it is made from, if any. */
  discoveryId?: string | null | undefined;
};

/** Creates a Practice in the Adoption Queue (P26). Nothing is adopted automatically. */
export async function createPractice(
  { db, clock, queue }: PracticeDependencies,
  userId: string,
  input: CreatePracticeInput
): Promise<
  { ok: true; practiceId: string } | { ok: false; reason: PracticeFailure | "discovery_not_found" }
> {
  const checked = checkPracticeInput(input);
  if (!checked.ok) return checked;
  const discoveryId = input.discoveryId ?? null;
  if (discoveryId && !(await ownsDiscovery({ db }, userId, discoveryId)))
    return { ok: false, reason: "discovery_not_found" };
  const { kind, title, why, weekdays } = checked.practice;
  const id = randomUUID();
  const now = clock.now();
  await db.transaction(async (tx) => {
    await tx.insert(practices).values({
      id,
      userId,
      discoveryId,
      madeFromDiscovery: discoveryId !== null,
      kind,
      title,
      why,
      state: "queued",
      ...freshRiskCheck(now),
      createdAt: now,
      updatedAt: now,
    });
    if (weekdays)
      await tx.insert(practiceSchedules).values({
        id: randomUUID(),
        userId,
        practiceId: id,
        weekdays,
        validFrom: today(clock),
        createdAt: now,
      });
  });
  await queue?.send(id, { kind: "risk_check" });
  return { ok: true, practiceId: id };
}

/**
 * Changes a Practice while it waits in the Adoption Queue: its kind, title, why
 * and schedule. Once adopted, its title is fixed (P46). A change to the wording
 * the risk check reads (title, why or kind) runs the check again.
 */
export async function editPractice(
  { db, clock, queue }: PracticeDependencies,
  userId: string,
  practiceId: string,
  input: PracticeInput
): Promise<{ ok: true } | { ok: false; reason: PracticeFailure | "not_found" | "not_queued" }> {
  const checked = checkPracticeInput(input);
  if (!checked.ok) return checked;
  const { kind, title, why, weekdays } = checked.practice;
  const now = clock.now();
  const result = await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ kind: practices.kind, title: practices.title, why: practices.why })
      .from(practices)
      .where(
        and(
          eq(practices.userId, userId),
          eq(practices.id, practiceId),
          eq(practices.state, "queued")
        )
      )
      .for("update");
    const rewritten =
      current !== undefined &&
      (current.kind !== kind || current.title !== title || current.why !== why);
    const updated = current
      ? await tx
          .update(practices)
          .set({ kind, title, why, updatedAt: now, ...(rewritten ? freshRiskCheck(now) : {}) })
          .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)))
          .returning({ id: practices.id })
      : [];
    if (updated.length === 0) {
      const exists = await tx.$count(
        practices,
        and(eq(practices.userId, userId), eq(practices.id, practiceId))
      );
      return {
        ok: false as const,
        reason: exists ? ("not_queued" as const) : ("not_found" as const),
      };
    }
    // A queued Practice has never counted a day, so its schedule is simply replaced.
    await tx
      .delete(practiceSchedules)
      .where(
        and(eq(practiceSchedules.userId, userId), eq(practiceSchedules.practiceId, practiceId))
      );
    if (weekdays)
      await tx.insert(practiceSchedules).values({
        id: randomUUID(),
        userId,
        practiceId,
        weekdays,
        validFrom: today(clock),
        createdAt: now,
      });
    return { ok: true as const, rewritten };
  });
  if (!result.ok) return result;
  if (result.rewritten) await queue?.send(practiceId, { kind: "risk_check" });
  return { ok: true };
}

/** Deletes a Practice with everything recorded for it. Returns false if it is not the user's. */
export async function deletePractice(
  { db }: Pick<PracticeDependencies, "db">,
  userId: string,
  practiceId: string
): Promise<boolean> {
  const deleted = await db
    .delete(practices)
    .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)))
    .returning({ id: practices.id });
  return deleted.length > 0;
}

const practiceColumns = {
  id: practices.id,
  kind: practices.kind,
  title: practices.title,
  why: practices.why,
  state: practices.state,
  discoveryId: practices.discoveryId,
  madeFromDiscovery: practices.madeFromDiscovery,
  riskCheckStatus: practices.riskCheckStatus,
  riskCheckReason: practices.riskCheckReason,
  riskCheckLevel: practices.riskCheckLevel,
  createdAt: practices.createdAt,
  updatedAt: practices.updatedAt,
};

/** Each Practice's current schedule: its latest version. */
async function currentSchedules(
  db: Database,
  userId: string,
  practiceIds: string[]
): Promise<Map<string, number[]>> {
  if (practiceIds.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([practiceSchedules.practiceId], {
      practiceId: practiceSchedules.practiceId,
      weekdays: practiceSchedules.weekdays,
    })
    .from(practiceSchedules)
    .where(
      and(eq(practiceSchedules.userId, userId), inArray(practiceSchedules.practiceId, practiceIds))
    )
    .orderBy(practiceSchedules.practiceId, desc(practiceSchedules.validFrom));
  return new Map(rows.map((row) => [row.practiceId, row.weekdays]));
}

async function withSchedules(
  db: Database,
  userId: string,
  rows: Array<
    Omit<Practice, "weekdays" | "discoveryDeleted" | "riskCheck"> & {
      madeFromDiscovery: boolean;
      riskCheckStatus: RiskCheck["status"];
      riskCheckReason: string | null;
    }
  >
): Promise<Practice[]> {
  const schedules = await currentSchedules(
    db,
    userId,
    rows.filter((row) => row.kind === "habit").map((row) => row.id)
  );
  return rows.map(({ madeFromDiscovery, riskCheckStatus, riskCheckReason, ...row }) => ({
    ...row,
    riskCheck: {
      status: riskCheckStatus,
      // A reason is shown for a check that ended without a result, or one paused by the global cap.
      reason:
        riskCheckStatus === "failed" ||
        riskCheckStatus === "skipped" ||
        (riskCheckStatus === "pending" && riskCheckReason === "global_cap_reached")
          ? (riskCheckReason as WorkReason | null)
          : null,
    },
    discoveryDeleted: madeFromDiscovery && row.discoveryId === null,
    weekdays: schedules.get(row.id) ?? null,
  }));
}

/** One of the user's Practices, or null if it does not exist or is someone else's. */
export async function getPractice(
  { db }: Pick<PracticeDependencies, "db">,
  userId: string,
  practiceId: string
): Promise<Practice | null> {
  const rows = await db
    .select(practiceColumns)
    .from(practices)
    .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)));
  const [practice] = await withSchedules(db, userId, rows);
  return practice ?? null;
}

export type PracticeSections = {
  /** Waiting to be adopted, newest first. */
  queue: Practice[];
  experimenting: Practice[];
  established: Practice[];
  /** Adopted Actions: open ones first, then done ones. */
  actions: Practice[];
  /** Dropped or stopped Habits. */
  inactive: Practice[];
};

/** All the user's Practices, in the sections of the Practices page (UX spec §7.2). */
export async function listPractices(
  { db }: Pick<PracticeDependencies, "db">,
  userId: string
): Promise<PracticeSections> {
  const rows = await db
    .select(practiceColumns)
    .from(practices)
    .where(eq(practices.userId, userId))
    .orderBy(desc(practices.createdAt), desc(practices.id));
  const all = await withSchedules(db, userId, rows);
  const inState = (...states: PracticeState[]) =>
    all.filter((practice) => states.includes(practice.state));
  return {
    queue: inState("queued"),
    experimenting: inState("experimenting"),
    established: inState("established"),
    actions: [...inState("open"), ...inState("done")],
    inactive: inState("inactive"),
  };
}

export type PracticeOfDiscovery = Pick<Practice, "id" | "kind" | "title" | "state">;

/** The Practices made from one of the user's Discoveries, oldest first (story 43). */
export async function practicesOfDiscovery(
  { db }: Pick<PracticeDependencies, "db">,
  userId: string,
  discoveryId: string
): Promise<PracticeOfDiscovery[]> {
  return db
    .select({
      id: practices.id,
      kind: practices.kind,
      title: practices.title,
      state: practices.state,
    })
    .from(practices)
    .where(and(eq(practices.userId, userId), eq(practices.discoveryId, discoveryId)))
    .orderBy(asc(practices.createdAt), asc(practices.id));
}

/**
 * A Habit's schedule as it stood on a local date (YYYY-MM-DD): the latest
 * version valid from that date or before, or the earliest version for an
 * earlier date. Null for an Action or a Practice that is not the user's.
 */
export async function scheduleOn(
  { db }: Pick<PracticeDependencies, "db">,
  userId: string,
  practiceId: string,
  localDate: string
): Promise<number[] | null> {
  const versions = await db
    .select({ weekdays: practiceSchedules.weekdays, validFrom: practiceSchedules.validFrom })
    .from(practiceSchedules)
    .where(and(eq(practiceSchedules.userId, userId), eq(practiceSchedules.practiceId, practiceId)))
    .orderBy(asc(practiceSchedules.validFrom));
  if (versions.length === 0) return null;
  const inForce = versions.filter((version) => version.validFrom <= localDate).at(-1);
  return (inForce ?? versions[0])?.weekdays ?? null;
}
