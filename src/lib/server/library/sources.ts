// Library module: Sources for manual Discoveries (P20, M1 spec stories 14, 15, 66, 67).
// Re-exported from ./index; other modules use them only through there.
import { and, count, desc, eq, max, sql } from "drizzle-orm";
import type { Database } from "../db";
import { discoveries, SOURCE_KINDS, sources } from "../db/schema";

type Deps = { db: Database };

export { SOURCE_KINDS };
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const SOURCE_LIMITS = { nameLength: 200, urlLength: 2_000, listSize: 200 } as const;

export const isSourceKind = (value: string): value is SourceKind =>
  (SOURCE_KINDS as readonly string[]).includes(value);

export type Source = {
  id: string;
  kind: SourceKind;
  name: string;
  url: string | null;
  /** Who made it, when known (a YouTube channel). */
  author?: string | null;
};

export type SourceWithUse = Source & {
  discoveryCount: number;
  /** When a Discovery was last filed under it, or when it was created if none was. */
  lastUsedAt: Date;
};

/** What the user typed to describe a Source: a name, a kind and an optional web address. */
export type SourceDetails = { kind: string; name: string; url?: string | undefined };

export type SourceFailure =
  "kind_invalid" | "name_empty" | "name_too_long" | "url_invalid" | "url_required";

/** Unicode NFC, outer whitespace removed and inner runs of whitespace collapsed to one space. */
function tidy(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

function isWebAddress(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol } = new URL(value);
  return protocol === "http:" || protocol === "https:";
}

/**
 * Checks and tidies Source details. A URL Source needs a web address; when its
 * name is left empty the address is used as the name. Any kind may carry one.
 */
export function checkSourceDetails(
  details: SourceDetails
): { ok: true; source: Omit<Source, "id"> } | { ok: false; reason: SourceFailure } {
  const kind = details.kind.trim();
  if (!isSourceKind(kind)) return { ok: false, reason: "kind_invalid" };
  let url: string | null = details.url?.trim() ? details.url.trim() : null;
  if (url && /^www\./i.test(url)) url = `https://${url}`;
  if (url && (url.length > SOURCE_LIMITS.urlLength || !isWebAddress(url)))
    return { ok: false, reason: "url_invalid" };
  if (kind === "url" && !url) return { ok: false, reason: "url_required" };
  const name = tidy(details.name) !== "" ? tidy(details.name) : (url ?? "");
  if (!name) return { ok: false, reason: "name_empty" };
  if (name.length > SOURCE_LIMITS.nameLength) return { ok: false, reason: "name_too_long" };
  return { ok: true, source: { kind, name, url } };
}

/** The user's Source with this name, ignoring case; the most recently used one if several share it. */
export async function findSourceByName(
  { db }: Deps,
  userId: string,
  name: string
): Promise<Source | null> {
  const [row] = await db
    .select({ id: sources.id, kind: sources.kind, name: sources.name, url: sources.url })
    .from(sources)
    .leftJoin(discoveries, eq(discoveries.sourceId, sources.id))
    .where(and(eq(sources.userId, userId), sql`lower(${sources.name}) = lower(${tidy(name)})`))
    .groupBy(sources.id)
    .orderBy(desc(sql`coalesce(max(${discoveries.createdAt}), ${sources.createdAt})`))
    .limit(1);
  return row ?? null;
}

const lastUsed = sql`coalesce(max(${discoveries.createdAt}), ${sources.createdAt})`;

/**
 * The user's Sources, most recently used first, with their number of
 * Discoveries. At most `SOURCE_LIMITS.listSize`.
 */
export async function listSources({ db }: Deps, userId: string): Promise<SourceWithUse[]> {
  const rows = await db
    .select({
      id: sources.id,
      kind: sources.kind,
      name: sources.name,
      url: sources.url,
      author: sources.author,
      discoveryCount: count(discoveries.id),
      createdAt: sources.createdAt,
      newest: max(discoveries.createdAt),
    })
    .from(sources)
    .leftJoin(
      discoveries,
      and(eq(discoveries.sourceId, sources.id), eq(discoveries.userId, userId))
    )
    .where(eq(sources.userId, userId))
    .groupBy(sources.id)
    .orderBy(desc(lastUsed), desc(sources.id))
    .limit(SOURCE_LIMITS.listSize);
  return rows.map(({ newest, createdAt, ...row }) => ({ ...row, lastUsedAt: newest ?? createdAt }));
}

/** One of the user's Sources with its use, or null if it does not exist or is someone else's. */
export async function getSource(
  { db }: Deps,
  userId: string,
  sourceId: string
): Promise<SourceWithUse | null> {
  const [row] = await db
    .select({
      id: sources.id,
      kind: sources.kind,
      name: sources.name,
      url: sources.url,
      author: sources.author,
      discoveryCount: count(discoveries.id),
      createdAt: sources.createdAt,
      newest: max(discoveries.createdAt),
    })
    .from(sources)
    .leftJoin(
      discoveries,
      and(eq(discoveries.sourceId, sources.id), eq(discoveries.userId, userId))
    )
    .where(and(eq(sources.userId, userId), eq(sources.id, sourceId)))
    .groupBy(sources.id);
  if (!row) return null;
  const { newest, createdAt, ...rest } = row;
  return { ...rest, lastUsedAt: newest ?? createdAt };
}

/** Replaces the name, kind and web address of one of the user's Sources. */
export async function updateSource(
  { db }: Deps,
  userId: string,
  sourceId: string,
  details: SourceDetails
): Promise<{ ok: true } | { ok: false; reason: SourceFailure | "not_found" }> {
  const checked = checkSourceDetails(details);
  if (!checked.ok) return checked;
  const updated = await db
    .update(sources)
    .set(checked.source)
    .where(and(eq(sources.userId, userId), eq(sources.id, sourceId)))
    .returning({ id: sources.id });
  return updated.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}
