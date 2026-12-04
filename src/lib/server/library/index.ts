// Library module: Captures, Discoveries, Notes and (later) Sources, Categories,
// Tags, review and search. It owns everything the user entered.
// Every operation takes the acting user's id and only ever touches that user's rows.
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, lt, or } from "drizzle-orm";
import * as z from "zod";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { captures, discoveries, notes } from "../db/schema";

export type LibraryDependencies = { db: Database; clock: Clock };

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

export type TextCaptureInput = z.input<typeof textCaptureInput>;

export type CaptureFailure = "text_empty" | "text_too_long" | "note_too_long" | "invalid_key";

export type CaptureResult =
  { ok: true; discoveryId: string; created: boolean } | { ok: false; reason: CaptureFailure };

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
  { db, clock }: LibraryDependencies,
  userId: string,
  input: TextCaptureInput
): Promise<CaptureResult> {
  const parsed = textCaptureInput.safeParse(input);
  if (!parsed.success) return { ok: false, reason: captureFailure(parsed.error) };
  const { text, idempotencyKey } = parsed.data;
  const note = parsed.data.note?.trim() ? parsed.data.note : undefined;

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
      if (!existing) throw new Error("capture exists without its Discovery");
      return { ok: true, discoveryId: existing.id, created: false };
    }

    const discoveryId = randomUUID();
    await tx
      .insert(discoveries)
      .values({ id: discoveryId, userId, captureId: capture.id, createdAt: now });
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
    return { ok: true, discoveryId, created: true };
  });
}

export type DiscoveryText = {
  /** "user" for the user's own words (shown as "You wrote"), "ai" for AI-written text. */
  author: "user" | "ai";
  text: string;
};

export type DiscoverySummary = DiscoveryText & {
  id: string;
  createdAt: Date;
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

function displayText(row: { aiText: string | null; captureText: string | null }): DiscoveryText {
  return row.aiText !== null
    ? { author: "ai", text: row.aiText }
    : { author: "user", text: row.captureText ?? "" };
}

/** The user's Discoveries, newest first, a page at a time. */
export async function listDiscoveries(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  options: { cursor?: string | undefined } = {}
): Promise<LibraryPage> {
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const rows = await db
    .select({
      id: discoveries.id,
      createdAt: discoveries.createdAt,
      aiText: discoveries.aiText,
      captureText: captures.text,
    })
    .from(discoveries)
    .innerJoin(captures, eq(discoveries.captureId, captures.id))
    .where(
      and(
        eq(discoveries.userId, userId),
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
    discoveries: page.map((row) => ({ id: row.id, createdAt: row.createdAt, ...displayText(row) })),
    nextCursor: rows.length > LIMITS.pageSize && last ? encodeCursor(last) : null,
  };
}

export type Note = { id: string; text: string; createdAt: Date; updatedAt: Date };

export type Discovery = DiscoverySummary & {
  reviewStatus: "unreviewed" | "kept" | "archived";
  notes: Note[];
};

/** One of the user's Discoveries, or null if it does not exist or belongs to someone else. */
export async function getDiscovery(
  { db }: Pick<LibraryDependencies, "db">,
  userId: string,
  discoveryId: string
): Promise<Discovery | null> {
  const [row] = await db
    .select({
      id: discoveries.id,
      createdAt: discoveries.createdAt,
      reviewStatus: discoveries.reviewStatus,
      aiText: discoveries.aiText,
      captureText: captures.text,
    })
    .from(discoveries)
    .innerJoin(captures, eq(discoveries.captureId, captures.id))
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

  return {
    id: row.id,
    createdAt: row.createdAt,
    reviewStatus: row.reviewStatus,
    ...displayText(row),
    notes: noteRows,
  };
}
