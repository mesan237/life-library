// Library module: URL Captures (M1 spec, "Capture as a stored record"; P18).
// Re-exported from ./index; other modules use it only through there.
import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { captures, categories, claims, discoveries, sources } from "../db/schema";

/** Query parameters that only track where a link was shared from. */
const TRACKING = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "yclid",
  "twclid",
  "ttclid",
  "li_fat_id",
  "mc_cid",
  "mc_eid",
  "igshid",
  "igsh",
  "_hsenc",
  "_hsmi",
  "mkt_tok",
  "ref_src",
  "ref_url",
  "si",
  "s_cid",
  "spm",
  "share_source",
]);

/**
 * The form of a URL used to recognise the same page (P18): http(s) only,
 * lower-case host, default port and fragment dropped, tracking parameters
 * (utm_*, fbclid, gclid…) removed and the rest sorted. Null if not a web address.
 */
export function normalizeUrl(input: string): string | null {
  let value = input.trim();
  if (/^www\./i.test(value)) value = `https://${value}`;
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) return null;
  url.hash = "";
  url.username = "";
  url.password = "";
  const kept = [...url.searchParams].filter(([name]) => {
    const key = name.toLowerCase();
    return !key.startsWith("utm_") && !TRACKING.has(key);
  });
  kept.sort(([a, x], [b, y]) => (a === b ? x.localeCompare(y) : a.localeCompare(b)));
  url.search = new URLSearchParams(kept).toString();
  return url.href;
}

export type UrlCaptureFailure = "url_invalid" | "note_too_long" | "invalid_key";

export type UrlCaptureResult =
  | {
      ok: true;
      sourceId: string;
      /** False for a duplicate URL and for a replayed capture. */
      created: boolean;
      /** Set when the URL was captured before: when its Source was created. */
      duplicateOf: { capturedAt: Date } | null;
    }
  | { ok: false; reason: UrlCaptureFailure };

type Deps = {
  db: Database;
  clock: Clock;
  onUrlCaptured?:
    | ((
        tx: Database,
        created: { userId: string; captureId: string; sourceId: string }
      ) => Promise<void>)
    | undefined;
};

const NOTE_LENGTH = 10_000;

function isUniqueViolation(error: unknown): boolean {
  const failure = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return failure?.code === "23505" || failure?.cause?.code === "23505";
}

/**
 * Saves a URL Capture. The URL and Note are stored exactly as entered. A URL
 * the user captured before (after normalisation) points at the existing Source
 * and starts nothing; a new one creates the Source and the Capture in one
 * transaction, and `onUrlCaptured` (wired to Processing) queues its extraction run.
 */
export async function captureUrl(
  { db, clock, onUrlCaptured }: Deps,
  userId: string,
  input: { url: string; note?: string | undefined; idempotencyKey: string }
): Promise<UrlCaptureResult> {
  const normalized = normalizeUrl(input.url);
  if (!normalized) return { ok: false, reason: "url_invalid" };
  if ((input.note?.length ?? 0) > NOTE_LENGTH) return { ok: false, reason: "note_too_long" };
  if (!/^[0-9a-f-]{36}$/i.test(input.idempotencyKey)) return { ok: false, reason: "invalid_key" };
  const note = input.note?.trim() ? input.note : undefined;

  const attempt = () =>
    db.transaction(async (tx): Promise<UrlCaptureResult> => {
      const now = clock.now();
      const [capture] = await tx
        .insert(captures)
        .values({
          id: randomUUID(),
          userId,
          kind: "url",
          url: input.url,
          note,
          idempotencyKey: input.idempotencyKey,
          createdAt: now,
        })
        .onConflictDoNothing({ target: [captures.userId, captures.idempotencyKey] })
        .returning({ id: captures.id });

      if (!capture) {
        // The same form sent again (an offline retry): the first send handled it.
        const [replayed] = await tx
          .select({ sourceId: captures.sourceId })
          .from(captures)
          .where(
            and(eq(captures.userId, userId), eq(captures.idempotencyKey, input.idempotencyKey))
          );
        if (!replayed?.sourceId) return { ok: false, reason: "invalid_key" };
        return { ok: true, sourceId: replayed.sourceId, created: false, duplicateOf: null };
      }

      const [existing] = await tx
        .select({ id: sources.id, createdAt: sources.createdAt })
        .from(sources)
        .where(and(eq(sources.userId, userId), eq(sources.normalizedUrl, normalized)));
      if (existing) {
        await tx.update(captures).set({ sourceId: existing.id }).where(eq(captures.id, capture.id));
        return {
          ok: true,
          sourceId: existing.id,
          created: false,
          duplicateOf: { capturedAt: existing.createdAt },
        };
      }

      const sourceId = randomUUID();
      await tx.insert(sources).values({
        id: sourceId,
        userId,
        kind: "url",
        // Named after its address until the page title is known.
        name: normalized.slice(0, 200),
        url: normalized,
        normalizedUrl: normalized,
        createdAt: now,
      });
      await tx.update(captures).set({ sourceId }).where(eq(captures.id, capture.id));
      await onUrlCaptured?.(tx, { userId, captureId: capture.id, sourceId });
      return { ok: true, sourceId, created: true, duplicateOf: null };
    });

  try {
    return await attempt();
  } catch (error) {
    // The same URL captured twice at the same moment: the second is a duplicate.
    if (isUniqueViolation(error)) return attempt();
    throw error;
  }
}

/** What extraction needs about a URL Capture: its address and the Source it belongs to. */
export async function getUrlCapture(
  { db }: { db: Database },
  userId: string,
  captureId: string
): Promise<{ url: string; sourceId: string; sourceName: string } | null> {
  const [row] = await db
    .select({ url: sources.url, sourceId: sources.id, sourceName: sources.name })
    .from(captures)
    .innerJoin(sources, eq(captures.sourceId, sources.id))
    .where(and(eq(captures.userId, userId), eq(captures.id, captureId)));
  return row?.url ? { url: row.url, sourceId: row.sourceId, sourceName: row.sourceName } : null;
}

/** Replaces a URL Source's placeholder name with the page title, unless the user renamed it. */
export async function nameSourceFromTitle(
  { db }: { db: Database },
  userId: string,
  sourceId: string,
  title: string
): Promise<void> {
  const name = title.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!name) return;
  await db
    .update(sources)
    .set({ name })
    .where(
      and(
        eq(sources.userId, userId),
        eq(sources.id, sourceId),
        eq(sources.name, sql`${sources.url}`)
      )
    );
}

/** The text of the Discoveries already extracted from a Source, in extraction order ("find more"). */
export async function extractedTexts(
  { db }: { db: Database },
  userId: string,
  sourceId: string
): Promise<string[]> {
  const rows = await db
    .select({ text: discoveries.aiText })
    .from(discoveries)
    .where(and(eq(discoveries.userId, userId), eq(discoveries.sourceId, sourceId)))
    .orderBy(asc(discoveries.createdAt));
  return rows.flatMap((row) => (row.text === null ? [] : [row.text]));
}

export type ExtractedDiscovery = {
  text: string;
  claims: Array<{ text: string; riskLevel: "low" | "elevated" | "high" }>;
};

/**
 * Stores the Discoveries an extraction run produced, with their Claims, filed
 * under Uncategorized. Pass the run's transaction as `db`. Returns each new
 * Discovery's id and Claim ids, in extraction order. Their creation times step
 * back one millisecond each, so newest-first lists show them in extraction order.
 */
export async function saveExtractedDiscoveries(
  { db, clock }: { db: Database; clock: Clock },
  userId: string,
  from: { captureId: string; sourceId: string; language: "en" | "fr" | "other" },
  extracted: ExtractedDiscovery[]
): Promise<Array<{ discoveryId: string; claimIds: string[] }>> {
  const now = clock.now().getTime();
  const saved: Array<{ discoveryId: string; claimIds: string[] }> = [];
  for (const [position, discovery] of extracted.entries()) {
    const discoveryId = randomUUID();
    const createdAt = new Date(now - position);
    await db.insert(discoveries).values({
      id: discoveryId,
      userId,
      captureId: from.captureId,
      sourceId: from.sourceId,
      aiText: discovery.text,
      language: from.language,
      categoryId: sql`(select ${categories.id} from ${categories} where ${categories.userId} = ${userId} and ${categories.isUncategorized})`,
      createdAt,
    });
    const claimRows = discovery.claims.map((claim, index) => ({
      id: randomUUID(),
      userId,
      discoveryId,
      position: index,
      text: claim.text,
      riskLevel: claim.riskLevel,
      createdAt,
    }));
    if (claimRows.length > 0) await db.insert(claims).values(claimRows);
    saved.push({ discoveryId, claimIds: claimRows.map((row) => row.id) });
  }
  return saved;
}
