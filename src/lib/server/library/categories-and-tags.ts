// Library module: Categories and Tags (P17, M1 spec stories 61, 64, 65).
// Re-exported from ./index; other modules use them only through there.
import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { categories, discoveries, discoveryTags, tags } from "../db/schema";

type Deps = { db: Database };

export const CATEGORY_LIMITS = { nameLength: 50 } as const;
export const TAG_LIMITS = { nameLength: 50 } as const;

/** Unicode NFC, outer whitespace removed and inner runs of whitespace collapsed to one space. */
function tidy(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

/** The stored form of a Tag: tidied and lower-cased. */
export function normalizeTag(value: string): string {
  return tidy(value).toLowerCase();
}

export type Category = {
  id: string;
  name: string;
  /** The one Category that cannot be renamed or deleted, and where Discoveries go by default. */
  isUncategorized: boolean;
};

export type CategoryWithCount = Category & { discoveryCount: number };

/** The user's Categories in alphabetical order, with "Uncategorized" last. */
export async function listCategories({ db }: Deps, userId: string): Promise<CategoryWithCount[]> {
  return db
    .select({
      id: categories.id,
      name: categories.name,
      isUncategorized: categories.isUncategorized,
      discoveryCount: count(discoveries.id),
    })
    .from(categories)
    .leftJoin(
      discoveries,
      and(eq(discoveries.categoryId, categories.id), eq(discoveries.userId, userId))
    )
    .where(eq(categories.userId, userId))
    .groupBy(categories.id)
    .orderBy(asc(categories.isUncategorized), sql`lower(${categories.name})`, asc(categories.name));
}

/** One of the user's Categories with its number of Discoveries, or null. */
export async function getCategory(
  deps: Deps,
  userId: string,
  categoryId: string
): Promise<CategoryWithCount | null> {
  const all = await listCategories(deps, userId);
  return all.find((category) => category.id === categoryId) ?? null;
}

export type CategoryNameFailure = "name_empty" | "name_too_long" | "name_taken";
export type CategoryFailure = CategoryNameFailure | "not_found" | "uncategorized";

function checkName(
  raw: string
): { ok: true; name: string } | { ok: false; reason: CategoryNameFailure } {
  const name = tidy(raw);
  if (!name) return { ok: false, reason: "name_empty" };
  if (name.length > CATEGORY_LIMITS.nameLength) return { ok: false, reason: "name_too_long" };
  return { ok: true, name };
}

async function nameTaken(db: Database, userId: string, name: string, exceptId?: string) {
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.userId, userId), sql`lower(${categories.name}) = lower(${name})`));
  return row !== undefined && row.id !== exceptId;
}

/** Postgres unique violation, for the race where two requests add the same name at once. */
function isUniqueViolation(error: unknown): boolean {
  const failure = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return failure?.code === "23505" || failure?.cause?.code === "23505";
}

/** Adds a Category to the user's list. Names are unique per user, ignoring case. */
export async function addCategory(
  { db }: Deps,
  userId: string,
  rawName: string
): Promise<{ ok: true; categoryId: string } | { ok: false; reason: CategoryNameFailure }> {
  const checked = checkName(rawName);
  if (!checked.ok) return checked;
  if (await nameTaken(db, userId, checked.name)) return { ok: false, reason: "name_taken" };
  const categoryId = randomUUID();
  try {
    await db.insert(categories).values({ id: categoryId, userId, name: checked.name });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "name_taken" };
    throw error;
  }
  return { ok: true, categoryId };
}

/** Renames one of the user's Categories. "Uncategorized" cannot be renamed. */
export async function renameCategory(
  { db }: Deps,
  userId: string,
  categoryId: string,
  rawName: string
): Promise<{ ok: true } | { ok: false; reason: CategoryFailure }> {
  const [category] = await db
    .select({ isUncategorized: categories.isUncategorized })
    .from(categories)
    .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)));
  if (!category) return { ok: false, reason: "not_found" };
  if (category.isUncategorized) return { ok: false, reason: "uncategorized" };
  const checked = checkName(rawName);
  if (!checked.ok) return checked;
  if (await nameTaken(db, userId, checked.name, categoryId))
    return { ok: false, reason: "name_taken" };
  try {
    await db
      .update(categories)
      .set({ name: checked.name })
      .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)));
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "name_taken" };
    throw error;
  }
  return { ok: true };
}

/**
 * Deletes one of the user's Categories after moving its Discoveries to
 * "Uncategorized", in one transaction. "Uncategorized" cannot be deleted.
 */
export async function deleteCategory(
  { db }: Deps,
  userId: string,
  categoryId: string
): Promise<{ ok: true; moved: number } | { ok: false; reason: "not_found" | "uncategorized" }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: categories.id, isUncategorized: categories.isUncategorized })
      .from(categories)
      .where(
        and(
          eq(categories.userId, userId),
          sql`(${categories.id} = ${categoryId} or ${categories.isUncategorized})`
        )
      );
    const category = rows.find((row) => row.id === categoryId);
    const uncategorized = rows.find((row) => row.isUncategorized);
    if (!category) return { ok: false, reason: "not_found" } as const;
    if (category.isUncategorized || !uncategorized)
      return { ok: false, reason: "uncategorized" } as const;

    const moved = await tx
      .update(discoveries)
      .set({ categoryId: uncategorized.id })
      .where(and(eq(discoveries.userId, userId), eq(discoveries.categoryId, categoryId)))
      .returning({ id: discoveries.id });
    await tx
      .delete(categories)
      .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)));
    return { ok: true, moved: moved.length } as const;
  });
}

/** Files one of the user's Discoveries under one of their Categories. */
export async function setDiscoveryCategory(
  { db }: Deps,
  userId: string,
  discoveryId: string,
  categoryId: string
): Promise<{ ok: true } | { ok: false; reason: "discovery_not_found" | "category_not_found" }> {
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)));
  if (!category) return { ok: false, reason: "category_not_found" };
  const updated = await db
    .update(discoveries)
    .set({ categoryId, categoryChosenByUser: true })
    .where(and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId)))
    .returning({ id: discoveries.id });
  return updated.length > 0 ? { ok: true } : { ok: false, reason: "discovery_not_found" };
}

/** The Tags of one Discovery, alphabetically. The caller has checked ownership. */
export async function tagsOf({ db }: Deps, userId: string, discoveryId: string): Promise<string[]> {
  const rows = await db
    .select({ name: tags.name })
    .from(discoveryTags)
    .innerJoin(tags, eq(discoveryTags.tagId, tags.id))
    .where(and(eq(discoveryTags.userId, userId), eq(discoveryTags.discoveryId, discoveryId)))
    .orderBy(asc(tags.name));
  return rows.map((row) => row.name);
}

export type TagFailure = "not_found" | "tag_empty" | "tag_too_long";

/**
 * Adds Tags to one of the user's Discoveries. `input` may hold several Tags
 * separated by commas. Each is trimmed and lower-cased; Tags the Discovery
 * already has are skipped. Returns the Discovery's Tags afterwards.
 */
export async function addTags(
  { db, clock }: Deps & { clock: Clock },
  userId: string,
  discoveryId: string,
  input: string
): Promise<{ ok: true; tags: string[] } | { ok: false; reason: TagFailure }> {
  const names = [...new Set(input.split(",").map(normalizeTag).filter(Boolean))];
  if (names.length === 0) return { ok: false, reason: "tag_empty" };
  if (names.some((name) => name.length > TAG_LIMITS.nameLength))
    return { ok: false, reason: "tag_too_long" };

  const found = await db.transaction(async (tx) => {
    const [discovery] = await tx
      .select({ id: discoveries.id })
      .from(discoveries)
      .where(and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId)));
    if (!discovery) return false;

    await attachTags(tx, userId, discoveryId, names, clock.now());
    return true;
  });
  if (!found) return { ok: false, reason: "not_found" };
  return { ok: true, tags: await tagsOf({ db }, userId, discoveryId) };
}

/** Attaches already-normalised Tags to a Discovery the caller has checked, creating new ones. */
async function attachTags(
  db: Database,
  userId: string,
  discoveryId: string,
  names: string[],
  now: Date
): Promise<void> {
  if (names.length === 0) return;
  await db
    .insert(tags)
    .values(names.map((name) => ({ id: randomUUID(), userId, name, createdAt: now })))
    .onConflictDoNothing({ target: [tags.userId, tags.name] });
  const tagRows = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.userId, userId), inArray(tags.name, names)));
  await db
    .insert(discoveryTags)
    .values(tagRows.map((tag) => ({ discoveryId, tagId: tag.id, userId })))
    .onConflictDoNothing();
}

/**
 * Saves an AI categorization (P17): files the Discovery under the chosen
 * Category unless the user already picked one by hand, and adds the suggested
 * Tags, normalised as the user's own. Tags already there, including ones the
 * user added, are kept. Pass a transaction as `db` to save it with the step that
 * produced it. Returns false if the Discovery or the Category no longer exists.
 */
export async function saveCategorization(
  { db, clock }: Deps & { clock: Clock },
  userId: string,
  discoveryId: string,
  result: { categoryId: string; tags: string[] }
): Promise<boolean> {
  const [discovery] = await db
    .select({ chosenByUser: discoveries.categoryChosenByUser })
    .from(discoveries)
    .where(and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId)));
  if (!discovery) return false;
  if (!discovery.chosenByUser) {
    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.userId, userId), eq(categories.id, result.categoryId)));
    if (!category) return false;
    await db
      .update(discoveries)
      .set({ categoryId: category.id })
      .where(and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId)));
  }
  const names = [...new Set(result.tags.map(normalizeTag))].filter(
    (name) => name.length > 0 && name.length <= TAG_LIMITS.nameLength
  );
  await attachTags(db, userId, discoveryId, names, clock.now());
  return true;
}

/** Removes one Tag from one of the user's Discoveries. Returns false if there was nothing to remove. */
export async function removeTag(
  { db }: Deps,
  userId: string,
  discoveryId: string,
  tagName: string
): Promise<boolean> {
  const [tag] = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.userId, userId), eq(tags.name, normalizeTag(tagName))));
  if (!tag) return false;
  const removed = await db
    .delete(discoveryTags)
    .where(
      and(
        eq(discoveryTags.userId, userId),
        eq(discoveryTags.discoveryId, discoveryId),
        eq(discoveryTags.tagId, tag.id)
      )
    )
    .returning({ tagId: discoveryTags.tagId });
  return removed.length > 0;
}

/** The user's Tags that are on at least one Discovery, most used first. */
export async function listTags(
  { db }: Deps,
  userId: string,
  { limit = 500 }: { limit?: number } = {}
): Promise<Array<{ name: string; discoveryCount: number }>> {
  return db
    .select({ name: tags.name, discoveryCount: count(discoveryTags.discoveryId) })
    .from(tags)
    .innerJoin(discoveryTags, eq(discoveryTags.tagId, tags.id))
    .where(eq(tags.userId, userId))
    .groupBy(tags.id)
    .orderBy(desc(count(discoveryTags.discoveryId)), asc(tags.name))
    .limit(limit);
}
