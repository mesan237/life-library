// Library module: Captures, Discoveries, Notes, Categories, Tags, Sources and
// (later) search. It owns everything the user entered.
// Every operation takes the acting user's id and only ever touches that user's rows.
import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import * as z from "zod";
import type { Clock } from "../clock";
import type { Database } from "../db";
import {
  captures,
  categories,
  claims,
  discoveries,
  notes,
  type RISK_LEVELS,
  sources,
} from "../db/schema";
import { tagsOf, type Category } from "./categories-and-tags";
import {
  checkSourceDetails,
  findSourceByName,
  type Source,
  type SourceDetails,
  type SourceFailure,
} from "./sources";

export * from "./categories-and-tags";
export * from "./sources";
export * from "./url-capture";
export * from "./search";

export type LibraryDependencies = {
  db: Database;
  clock: Clock;
  /**
   * Called inside the transaction that creates a Discovery, so work that must
   * exist with it (its processing steps) is created atomically. Library does not
   * know what it does: the application wires it (ARCHITECTURE, principle 1).
   */
  onDiscoveryCreated?:
    ((tx: Database, created: { userId: string; discoveryId: string }) => Promise<void>) | undefined;
  /** Called inside the transaction that creates a URL Capture and its Source (its extraction run). */
  onUrlCaptured?:
    | ((
        tx: Database,
        created: { userId: string; captureId: string; sourceId: string }
      ) => Promise<void>)
    | undefined;
};

export const LIMITS = {
  textLength: 10_000,
  noteLength: 10_000,
  pageSize: 30,
} as const;

const textCaptureInput = z.object({
  text: z
    .string()
    .max(LIMITS.textLength)
    .refine((text) => text.trim().length > 0, "empty"),
  note: z.string().max(LIMITS.noteLength).optional(),
  idempotencyKey: z.uuid(),
});

export type TextCaptureInput = z.input<typeof textCaptureInput> & {
  /** An existing Source by id, or one described by name: reused when the user has one with that name, created otherwise. */
  source?: { id: string } | SourceDetails | undefined;
};

export type CaptureFailure =
  | "text_empty"
  | "text_too_long"
  | "note_too_long"
  | "invalid_key"
  | "source_not_found"
  | `source_${SourceFailure}`;

export type CaptureResult =
  /** `discoveryId` is null when the key was seen before and its Discovery has since been deleted. */
  | { ok: true; discoveryId: string | null; created: boolean }
  | { ok: false; reason: CaptureFailure };

/** True when the input is one web address and nothing else, as when a link is pasted. */
export function isSingleUrl(input: string): boolean {
  const value = input.trim();
  if (/\s/.test(value)) return false;
  if (/^www\.[^.]+\./i.test(value)) return true;
  if (!/^https?:\/\//i.test(value)) return false;
  return URL.canParse(value);
}

function captureFailure(error: z.ZodError): CaptureFailure {
  const issue = error.issues[0];
  const field = issue?.path[0];
  if (field === "note") return "note_too_long";
  if (field === "idempotencyKey") return "invalid_key";
  return issue?.code === "too_big" ? "text_too_long" : "text_empty";
}

/**
 * Saves typed text as a Capture and its one Discovery, in one transaction.
 * The text and Note are stored exactly as entered. Sending the same
 * idempotency key again returns the Discovery already created.
 */
export async function captureText(
  { db, clock, onDiscoveryCreated }: LibraryDependencies,
  userId: string,
  input: TextCaptureInput
): Promise<CaptureResult> {
  const parsed = textCaptureInput.safeParse(input);
  if (!parsed.success) return { ok: false, reason: captureFailure(parsed.error) };
  const { text, idempotencyKey } = parsed.data;
  const note = parsed.data.note?.trim() ? parsed.data.note : undefined;

  // Resolve the Source before writing: an existing one by id or name, or details for a new one.
  let existingSourceId: string | null = null;
  let newSource: Omit<Source, "id"> | null = null;
  if (input.source && "id" in input.source) {
    const [owned] = await db
      .select({ id: sources.id })
      .from(sources)
      .where(and(eq(sources.userId, userId), eq(sources.id, input.source.id)));
    if (!owned) return { ok: false, reason: "source_not_found" };
    existingSourceId = owned.id;
  } else if (input.source) {
    const checked = checkSourceDetails(input.source);
    if (!checked.ok) return { ok: false, reason: `source_${checked.reason}` };
    const existing = await findSourceByName({ db }, userId, checked.source.name);
    if (existing) existingSourceId = existing.id;
    else newSource = checked.source;
  }

  return db.transaction(async (tx) => {
    const now = clock.now();
    const [capture] = await tx
      .insert(captures)
      .values({
        id: randomUUID(),
        userId,
        kind: "text",
        text,
        note,
        idempotencyKey,
        createdAt: now,
      })
      .onConflictDoNothing({ target: [captures.userId, captures.idempotencyKey] })
      .returning({ id: captures.id });

    if (!capture) {
      const [existing] = await tx
        .select({ id: discoveries.id })
        .from(discoveries)
        .innerJoin(captures, eq(discoveries.captureId, captures.id))
        .where(and(eq(captures.userId, userId), eq(captures.idempotencyKey, idempotencyKey)))
        .orderBy(asc(discoveries.createdAt))
        .limit(1);
      return { ok: true, discoveryId: existing?.id ?? null, created: false };
    }

    let sourceId = existingSourceId;
    if (newSource) {
      sourceId = randomUUID();
      await tx.insert(sources).values({ id: sourceId, userId, ...newSource, createdAt: now });
    }

    const discoveryId = randomUUID();
    // New Discoveries start in the user's "Uncategorized" Category.
    await tx.insert(discoveries).values({
      id: discoveryId,
      userId,
      captureId: capture.id,
      sourceId,
      categoryId: sql`(select ${categories.id} from ${categories} where ${categories.userId} = ${userId} and ${categories.isUncategorized})`,
      createdAt: now,
    });
    if (note) {
      await tx.insert(notes).values({
        id: randomUUID(),
        userId,
        discoveryId,
        text: note,
        createdAt: now,
        updatedAt: now,
      });
    }
    await onDiscoveryCreated?.(tx, { userId, discoveryId });
    return { ok: true, discoveryId, created: true };
  });
}

export type DiscoveryText = {
  /** "user" for the user's own words (shown as "You wrote"), "ai" for AI-written text. */
  author: "user" | "ai";
  text: string;
};

export const REVIEW_STATUSES = ["unreviewed", "kept", "archived"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export type RiskLevel = (typeof RISK_LEVELS)[number];
export type Language = "en" | "fr" | "other";

export type DiscoverySummary = DiscoveryText & {
  id: string;
  createdAt: Date;
  reviewStatus: ReviewStatus;
  category: Category;
  /** The Source name, for list rows; null when the Discovery has no Source. */
  sourceName: string | null;
  /** The strongest Risk level among its Claims when above Low, for list rows (UX spec §3.5). */
  highestRisk: "elevated" | "high" | null;
};

export type LibraryPage = {
  discoveries: DiscoverySummary[];
  /** Pass back to `listDiscoveries` for the next page; null on the last page. */
  nextCursor: string | null;
};

function encodeCursor(item: { createdAt: Date; id: string }): string {
  return Buffer.from(`${item.createdAt.toISOString()}|${item.id}`).toString("base64url");
}

function decodeCursor(cursor: string): { createdAt: Date; id: string } | null {
  const [iso, id] = Buffer.from(cursor, "base64url").toString().split("|");
  const createdAt = new Date(iso ?? "");
  return id && !Number.isNaN(createdAt.getTime()) ? { createdAt, id } : null;
}

const summaryColumns = {
  id: discoveries.id,
  createdAt: discoveries.createdAt,
  reviewStatus: discoveries.reviewStatus,
  aiText: discoveries.aiText,
  captureText: captures.text,
  categoryId: categories.id,
  categoryName: categories.name,
  categoryIsUncategorized: categories.isUncategorized,
  sourceId: discoveries.sourceId,
  sourceName: sources.name,
  summary: discoveries.summary,
  language: discoveries.language,
  // 2 = high, 1 = elevated, 0 = low or no Claims.
  riskRank:
    sql<number>`coalesce((select max(case ${claims.riskLevel} when 'high' then 2 when 'elevated' then 1 else 0 end) from ${claims} where ${claims.discoveryId} = ${discoveries.id}), 0)`.mapWith(
      Number
    ),
};

type SummaryRow = {
  id: string;
  createdAt: Date;
  reviewStatus: ReviewStatus;
  aiText: string | null;
  captureText: string | null;
  categoryId: string;
  categoryName: string;
  categoryIsUncategorized: boolean;
  sourceId: string | null;
  sourceName: string | null;
  summary: string | null;
  language: Language | null;
  riskRank: number;
};

function toSummary(row: SummaryRow): DiscoverySummary {
  return {
    id: row.id,
    createdAt: row.createdAt,
    reviewStatus: row.reviewStatus,
    ...displayText(row),
    category: {
      id: row.categoryId,
      name: row.categoryName,
      isUncategorized: row.categoryIsUncategorized,
    },
    sourceName: row.sourceName,
    highestRisk: row.riskRank === 2 ? "high" : row.riskRank === 1 ? "elevated" : null,
  };
}

function displayText(row: { aiText: string | null; captureText: string | null }): DiscoveryText {
  return row.aiText !== null
    ? { author: "ai", text: row.aiText }
    : { author: "user", text: row.captureText ?? "" };
}

/** The user's Discoveries, newest first, a page at a time. */
export async function listDiscoveries(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  options: {
    cursor?: string | undefined;
    reviewStatus?: ReviewStatus | undefined;
    sourceId?: string | undefined;
  } = {}
): Promise<LibraryPage> {
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const rows = await db
    .select(summaryColumns)
    .from(discoveries)
    .innerJoin(captures, eq(discoveries.captureId, captures.id))
    .innerJoin(categories, eq(discoveries.categoryId, categories.id))
    .leftJoin(sources, eq(discoveries.sourceId, sources.id))
    .where(
      and(
        eq(discoveries.userId, userId),
        options.reviewStatus ? eq(discoveries.reviewStatus, options.reviewStatus) : undefined,
        options.sourceId ? eq(discoveries.sourceId, options.sourceId) : undefined,
        after
          ? or(
              lt(discoveries.createdAt, after.createdAt),
              and(eq(discoveries.createdAt, after.createdAt), lt(discoveries.id, after.id))
            )
          : undefined
      )
    )
    .orderBy(desc(discoveries.createdAt), desc(discoveries.id))
    .limit(LIMITS.pageSize + 1);

  const page = rows.slice(0, LIMITS.pageSize);
  const last = page.at(-1);
  return {
    discoveries: page.map(toSummary),
    nextCursor: rows.length > LIMITS.pageSize && last ? encodeCursor(last) : null,
  };
}

export type Note = { id: string; text: string; createdAt: Date; updatedAt: Date };

export type Claim = { id: string; text: string; riskLevel: RiskLevel };

export type Discovery = DiscoverySummary & {
  /** AI-written; null until the Summary step completes. */
  summary: string | null;
  /** Detected with its Claims; null until then. */
  language: Language | null;
  /** In the order the AI gave them, most important first. */
  claims: Claim[];
  source: Source | null;
  notes: Note[];
  /** Trimmed and lower-cased, alphabetical. */
  tags: string[];
};

/** One of the user's Discoveries, or null if it does not exist or belongs to someone else. */
export async function getDiscovery(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  discoveryId: string
): Promise<Discovery | null> {
  const [row] = await db
    .select(summaryColumns)
    .from(discoveries)
    .innerJoin(captures, eq(discoveries.captureId, captures.id))
    .innerJoin(categories, eq(discoveries.categoryId, categories.id))
    .leftJoin(sources, eq(discoveries.sourceId, sources.id))
    .where(and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId)));
  if (!row) return null;

  const noteRows = await db
    .select({
      id: notes.id,
      text: notes.text,
      createdAt: notes.createdAt,
      updatedAt: notes.updatedAt,
    })
    .from(notes)
    .where(and(eq(notes.userId, userId), eq(notes.discoveryId, discoveryId)))
    .orderBy(desc(notes.createdAt));

  const [source] = row.sourceId
    ? await db
        .select({ id: sources.id, kind: sources.kind, name: sources.name, url: sources.url })
        .from(sources)
        .where(and(eq(sources.userId, userId), eq(sources.id, row.sourceId)))
    : [];

  return {
    ...toSummary(row),
    summary: row.summary,
    language: row.language,
    claims: await db
      .select({ id: claims.id, text: claims.text, riskLevel: claims.riskLevel })
      .from(claims)
      .where(and(eq(claims.userId, userId), eq(claims.discoveryId, discoveryId)))
      .orderBy(asc(claims.position)),
    source: source ?? null,
    notes: noteRows,
    tags: await tagsOf({ db }, userId, discoveryId),
  };
}

/** How many of the user's Discoveries have each review status. */
export async function countByReviewStatus(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string
): Promise<Record<ReviewStatus, number>> {
  const rows = await db
    .select({ status: discoveries.reviewStatus, total: count() })
    .from(discoveries)
    .where(eq(discoveries.userId, userId))
    .groupBy(discoveries.reviewStatus);
  const counts: Record<ReviewStatus, number> = { unreviewed: 0, kept: 0, archived: 0 };
  for (const row of rows) counts[row.status] = row.total;
  return counts;
}

/** Sets the review status the user chose (P16). Returns false if the Discovery is not theirs. */
export async function setReviewStatus(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  discoveryId: string,
  status: ReviewStatus
): Promise<boolean> {
  const updated = await db
    .update(discoveries)
    .set({ reviewStatus: status })
    .where(and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId)))
    .returning({ id: discoveries.id });
  return updated.length > 0;
}

/**
 * Deletes a Discovery with everything that belongs to it (Claims, Notes,
 * Tag links and processing steps now; Evaluations and Evidence later). The Capture and any Source stay.
 * Returns false if the Discovery is not theirs.
 */
export async function deleteDiscovery(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  discoveryId: string
): Promise<boolean> {
  const deleted = await db
    .delete(discoveries)
    .where(and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId)))
    .returning({ id: discoveries.id });
  return deleted.length > 0;
}

const noteText = z
  .string()
  .max(LIMITS.noteLength)
  .refine((text) => text.trim().length > 0, "empty");

export type NoteFailure = "not_found" | "text_empty" | "text_too_long";

function noteFailure(error: z.ZodError): NoteFailure {
  return error.issues[0]?.code === "too_big" ? "text_too_long" : "text_empty";
}

/** Adds one of the user's own Notes to their Discovery, stored as typed. */
export async function addNote(
  { db, clock }: LibraryDependencies,
  userId: string,
  discoveryId: string,
  text: string
): Promise<{ ok: true; noteId: string } | { ok: false; reason: NoteFailure }> {
  const parsed = noteText.safeParse(text);
  if (!parsed.success) return { ok: false, reason: noteFailure(parsed.error) };

  const [discovery] = await db
    .select({ id: discoveries.id })
    .from(discoveries)
    .where(and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId)));
  if (!discovery) return { ok: false, reason: "not_found" };

  const now = clock.now();
  const noteId = randomUUID();
  await db
    .insert(notes)
    .values({ id: noteId, userId, discoveryId, text: parsed.data, createdAt: now, updatedAt: now });
  return { ok: true, noteId };
}

/** Replaces the text of one of the user's Notes. */
export async function editNote(
  { db, clock }: LibraryDependencies,
  userId: string,
  noteId: string,
  text: string
): Promise<{ ok: true } | { ok: false; reason: NoteFailure }> {
  const parsed = noteText.safeParse(text);
  if (!parsed.success) return { ok: false, reason: noteFailure(parsed.error) };

  const updated = await db
    .update(notes)
    .set({ text: parsed.data, updatedAt: clock.now() })
    .where(and(eq(notes.userId, userId), eq(notes.id, noteId)))
    .returning({ id: notes.id });
  return updated.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}

/** Deletes one of the user's Notes. Returns false if it is not theirs. */
export async function deleteNote(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  noteId: string
): Promise<boolean> {
  const deleted = await db
    .delete(notes)
    .where(and(eq(notes.userId, userId), eq(notes.id, noteId)))
    .returning({ id: notes.id });
  return deleted.length > 0;
}

/**
 * Stores the AI-written Summary of one of the user's Discoveries. Pass a
 * transaction as `db` to save it together with the step that produced it.
 * Returns false if the Discovery no longer exists.
 */
export async function saveSummary(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  discoveryId: string,
  summary: string
): Promise<boolean> {
  const updated = await db
    .update(discoveries)
    .set({ summary })
    .where(and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId)))
    .returning({ id: discoveries.id });
  return updated.length > 0;
}

/**
 * Stores the Claims extracted from one of the user's Discoveries and its
 * language, replacing any it had. Pass a transaction as `db` to save them with
 * the step that produced them. Returns the new Claims' ids, or null if the
 * Discovery no longer exists.
 */
export async function saveClaims(
  { db, clock }: Pick<LibraryDependencies, "db" | "clock">,
  userId: string,
  discoveryId: string,
  extracted: { language: Language; claims: Array<{ text: string; riskLevel: RiskLevel }> }
): Promise<string[] | null> {
  const updated = await db
    .update(discoveries)
    .set({ language: extracted.language })
    .where(and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId)))
    .returning({ id: discoveries.id });
  if (updated.length === 0) return null;
  await db
    .delete(claims)
    .where(and(eq(claims.userId, userId), eq(claims.discoveryId, discoveryId)));
  const rows = extracted.claims.map((claim, position) => ({ id: randomUUID(), claim, position }));
  if (rows.length > 0) {
    const now = clock.now();
    await db.insert(claims).values(
      rows.map(({ id, claim, position }) => ({
        id,
        userId,
        discoveryId,
        position,
        text: claim.text,
        riskLevel: claim.riskLevel,
        createdAt: now,
      }))
    );
  }
  return rows.map((row) => row.id);
}

export type ClaimWithDiscovery = Claim & {
  discoveryId: string;
  discoveryText: DiscoveryText;
  /** The language detected for the Discovery's content; null if not detected. */
  language: Language | null;
};

/** One of the user's Claims with the Discovery it belongs to, or null. */
export async function getClaim(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  claimId: string
): Promise<ClaimWithDiscovery | null> {
  const [row] = await db
    .select({
      id: claims.id,
      text: claims.text,
      riskLevel: claims.riskLevel,
      discoveryId: claims.discoveryId,
      aiText: discoveries.aiText,
      captureText: captures.text,
      language: discoveries.language,
    })
    .from(claims)
    .innerJoin(discoveries, eq(claims.discoveryId, discoveries.id))
    .innerJoin(captures, eq(discoveries.captureId, captures.id))
    .where(and(eq(claims.userId, userId), eq(claims.id, claimId)));
  if (!row) return null;
  return {
    id: row.id,
    text: row.text,
    riskLevel: row.riskLevel,
    discoveryId: row.discoveryId,
    discoveryText: displayText(row),
    language: row.language,
  };
}

/** The ids of a Discovery's Claims, in order. Empty if it has none or is not the user's. */
export async function claimIdsOf(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  discoveryId: string
): Promise<string[]> {
  const rows = await db
    .select({ id: claims.id })
    .from(claims)
    .where(and(eq(claims.userId, userId), eq(claims.discoveryId, discoveryId)))
    .orderBy(asc(claims.position));
  return rows.map((row) => row.id);
}

/** True when the Discovery exists and is the user's. */
export async function ownsDiscovery(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  discoveryId: string
): Promise<boolean> {
  return (
    (await db.$count(
      discoveries,
      and(eq(discoveries.userId, userId), eq(discoveries.id, discoveryId))
    )) > 0
  );
}

/** The Claims of several of the user's Discoveries (id and Risk level), by Discovery id. */
export async function claimRisksOf(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  discoveryIds: string[]
): Promise<Map<string, Array<{ id: string; riskLevel: RiskLevel }>>> {
  const byDiscovery = new Map<string, Array<{ id: string; riskLevel: RiskLevel }>>();
  if (discoveryIds.length === 0) return byDiscovery;
  const rows = await db
    .select({ id: claims.id, discoveryId: claims.discoveryId, riskLevel: claims.riskLevel })
    .from(claims)
    .where(and(eq(claims.userId, userId), inArray(claims.discoveryId, discoveryIds)))
    .orderBy(asc(claims.discoveryId), asc(claims.position));
  for (const { discoveryId, ...claim } of rows)
    byDiscovery.set(discoveryId, [...(byDiscovery.get(discoveryId) ?? []), claim]);
  return byDiscovery;
}

/** What an embedding is computed from (M3, P57): a Discovery's owner, text and Summary. */
export type EmbeddingInput = { id: string; userId: string; text: string; summary: string | null };

/**
 * For the worker, across users: the embedding inputs of the Discoveries given by
 * id, or of the next `limit` Discoveries after `afterId` in id order (the
 * Retrieval sweep walks the whole library this way, a page at a time).
 */
export async function embeddingInputs(
  { db }: Pick<LibraryDependencies, "db">,
  select: { ids: string[] } | { afterId: string | null; limit: number }
): Promise<EmbeddingInput[]> {
  const query = db
    .select({
      id: discoveries.id,
      userId: discoveries.userId,
      // A Discovery shows its AI text when it has one, otherwise its Capture's text.
      text: sql<string>`coalesce(${discoveries.aiText}, ${captures.text}, '')`,
      summary: discoveries.summary,
    })
    .from(discoveries)
    .innerJoin(captures, eq(discoveries.captureId, captures.id));
  if ("ids" in select) {
    if (select.ids.length === 0) return [];
    return query.where(inArray(discoveries.id, select.ids));
  }
  return query
    .where(select.afterId ? gt(discoveries.id, select.afterId) : undefined)
    .orderBy(asc(discoveries.id))
    .limit(select.limit);
}
