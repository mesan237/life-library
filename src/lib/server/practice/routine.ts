// Practice module: Routines, named and ordered groups of Habits (M2 ticket 06;
// M2 spec, "Routines", decision 1). Re-exported from ./index.
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, max } from "drizzle-orm";
import { lockPracticeSettings } from "../account";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { practices, routines } from "../db/schema";
import { lengthOf, tidy, type PracticeState } from "./input";

type Dependencies = { db: Database; clock: Clock };

export const ROUTINE_NAME_LENGTH = 60;

export type RoutineNameFailure = "name_empty" | "name_too_long";

export type Direction = "up" | "down";

export type Routine = {
  id: string;
  name: string;
  /** Its Habits in order, whatever their state. */
  habits: Array<{ id: string; title: string; state: PracticeState }>;
};

function checkName(
  name: string
): { ok: true; name: string } | { ok: false; reason: RoutineNameFailure } {
  const tidied = tidy(name);
  if (!tidied) return { ok: false, reason: "name_empty" };
  if (lengthOf(tidied) > ROUTINE_NAME_LENGTH) return { ok: false, reason: "name_too_long" };
  return { ok: true, name: tidied };
}

/** The user's Routines in order, each with its Habits in order. */
export async function listRoutines({ db }: { db: Database }, userId: string): Promise<Routine[]> {
  const rows = await db
    .select({ id: routines.id, name: routines.name })
    .from(routines)
    .where(eq(routines.userId, userId))
    .orderBy(asc(routines.position), asc(routines.createdAt), asc(routines.id));
  if (rows.length === 0) return [];
  const members = await db
    .select({
      id: practices.id,
      title: practices.title,
      state: practices.state,
      routineId: practices.routineId,
    })
    .from(practices)
    .where(
      and(
        eq(practices.userId, userId),
        inArray(
          practices.routineId,
          rows.map((row) => row.id)
        )
      )
    )
    .orderBy(asc(practices.routinePosition), asc(practices.createdAt), asc(practices.id));
  return rows.map((routine) => ({
    ...routine,
    habits: members
      .filter((member) => member.routineId === routine.id)
      .map(({ id, title, state }) => ({ id, title, state })),
  }));
}

/** Adds a Routine after the user's others. */
export async function createRoutine(
  { db, clock }: Dependencies,
  userId: string,
  name: string
): Promise<
  { ok: true; routineId: string } | { ok: false; reason: RoutineNameFailure | "not_found" }
> {
  const checked = checkName(name);
  if (!checked.ok) return checked;
  return db.transaction(async (tx) => {
    // Locking the user serialises changes to the order.
    if (!(await lockPracticeSettings(tx, userId))) return { ok: false, reason: "not_found" };
    const [last] = await tx
      .select({ position: max(routines.position) })
      .from(routines)
      .where(eq(routines.userId, userId));
    const id = randomUUID();
    const now = clock.now();
    await tx.insert(routines).values({
      id,
      userId,
      name: checked.name,
      position: (last?.position ?? 0) + 1,
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true, routineId: id };
  });
}

export async function renameRoutine(
  { db, clock }: Dependencies,
  userId: string,
  routineId: string,
  name: string
): Promise<{ ok: true } | { ok: false; reason: RoutineNameFailure | "not_found" }> {
  const checked = checkName(name);
  if (!checked.ok) return checked;
  const updated = await db
    .update(routines)
    .set({ name: checked.name, updatedAt: clock.now() })
    .where(and(eq(routines.userId, userId), eq(routines.id, routineId)))
    .returning({ id: routines.id });
  return updated.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}

/** Deletes a Routine; its Habits stay, ungrouped. Returns false if it is not the user's. */
export async function deleteRoutine(
  { db }: { db: Database },
  userId: string,
  routineId: string
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx
      .update(practices)
      .set({ routineId: null, routinePosition: null })
      .where(and(eq(practices.userId, userId), eq(practices.routineId, routineId)));
    const deleted = await tx
      .delete(routines)
      .where(and(eq(routines.userId, userId), eq(routines.id, routineId)))
      .returning({ id: routines.id });
    return deleted.length > 0;
  });
}

/** Swaps a Routine with the one before or after it. At either end, nothing moves. */
export async function moveRoutine(
  { db }: { db: Database },
  userId: string,
  routineId: string,
  direction: Direction
): Promise<{ ok: true } | { ok: false; reason: "not_found" }> {
  return db.transaction(async (tx) => {
    if (!(await lockPracticeSettings(tx, userId))) return { ok: false, reason: "not_found" };
    const ordered = await tx
      .select({ id: routines.id, position: routines.position })
      .from(routines)
      .where(eq(routines.userId, userId))
      .orderBy(asc(routines.position), asc(routines.createdAt), asc(routines.id));
    const index = ordered.findIndex((routine) => routine.id === routineId);
    if (index < 0) return { ok: false, reason: "not_found" };
    const other = ordered[direction === "up" ? index - 1 : index + 1];
    if (!other) return { ok: true };
    // Renumber in the new order, so equal positions can't stall a move.
    const reordered = ordered.map((routine) => routine.id);
    reordered[index] = other.id;
    reordered[ordered.indexOf(other)] = routineId;
    for (const [position, id] of reordered.entries())
      await tx
        .update(routines)
        .set({ position: position + 1 })
        .where(and(eq(routines.userId, userId), eq(routines.id, id)));
    return { ok: true };
  });
}

/**
 * Puts one of the user's Habits at the end of one of their Routines, or takes it
 * out (`routineId` null). A Habit is in at most one Routine, so this moves it.
 */
export async function setRoutine(
  { db, clock }: Dependencies,
  userId: string,
  practiceId: string,
  routineId: string | null
): Promise<{ ok: true } | { ok: false; reason: "not_found" | "routine_not_found" | "not_habit" }> {
  return db.transaction(async (tx) => {
    if (!(await lockPracticeSettings(tx, userId))) return { ok: false, reason: "not_found" };
    const [practice] = await tx
      .select({ kind: practices.kind, routineId: practices.routineId })
      .from(practices)
      .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)));
    if (!practice) return { ok: false, reason: "not_found" };
    if (practice.kind !== "habit") return { ok: false, reason: "not_habit" };
    if (practice.routineId === routineId) return { ok: true };
    let position: number | null = null;
    if (routineId) {
      const owned = await tx.$count(
        routines,
        and(eq(routines.userId, userId), eq(routines.id, routineId))
      );
      if (!owned) return { ok: false, reason: "routine_not_found" };
      const [last] = await tx
        .select({ position: max(practices.routinePosition) })
        .from(practices)
        .where(and(eq(practices.userId, userId), eq(practices.routineId, routineId)));
      position = (last?.position ?? 0) + 1;
    }
    await tx
      .update(practices)
      .set({ routineId, routinePosition: position, updatedAt: clock.now() })
      .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)));
    return { ok: true };
  });
}

/** Swaps a Habit with the one before or after it in its Routine. At either end, nothing moves. */
export async function moveInRoutine(
  { db }: { db: Database },
  userId: string,
  practiceId: string,
  direction: Direction
): Promise<{ ok: true } | { ok: false; reason: "not_found" | "not_in_routine" }> {
  return db.transaction(async (tx) => {
    if (!(await lockPracticeSettings(tx, userId))) return { ok: false, reason: "not_found" };
    const [practice] = await tx
      .select({ routineId: practices.routineId })
      .from(practices)
      .where(and(eq(practices.userId, userId), eq(practices.id, practiceId)));
    if (!practice) return { ok: false, reason: "not_found" };
    if (!practice.routineId) return { ok: false, reason: "not_in_routine" };
    const ordered = await tx
      .select({ id: practices.id })
      .from(practices)
      .where(and(eq(practices.userId, userId), eq(practices.routineId, practice.routineId)))
      .orderBy(asc(practices.routinePosition), asc(practices.createdAt), asc(practices.id));
    const index = ordered.findIndex((member) => member.id === practiceId);
    const swapWith = direction === "up" ? index - 1 : index + 1;
    const other = ordered[swapWith];
    if (!other) return { ok: true };
    const reordered = ordered.map((member) => member.id);
    reordered[index] = other.id;
    reordered[swapWith] = practiceId;
    for (const [position, id] of reordered.entries())
      await tx
        .update(practices)
        .set({ routinePosition: position + 1 })
        .where(and(eq(practices.userId, userId), eq(practices.id, id)));
    return { ok: true };
  });
}
