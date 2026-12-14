// Library module: keyword search and filters (M1 spec, "Search"; stories 68–71).
// Re-exported from ./index; other modules use it only through there.
import { and, desc, eq, exists, inArray, sql, type SQL } from "drizzle-orm";
import type { Database } from "../db";
import {
  captures,
  categories,
  claims,
  discoveries,
  discoveryTags,
  sources,
  tags,
  users,
} from "../db/schema";
import { normalizeTag } from "./categories-and-tags";

export const SEARCH_PAGE_SIZE = 30;

/** Private markers around matched words in highlights; split into segments before display. */
const START = "\u0001";
const STOP = "\u0002";

export type SearchFilters = {
  categoryId?: string | undefined;
  /** A Tag name, normalised like the user's own. */
  tag?: string | undefined;
  sourceId?: string | undefined;
  reviewStatus?: "unreviewed" | "kept" | "archived" | undefined;
  /**
   * Only Discoveries with one of these Claims (the Verdict filter: the caller
   * asks Evaluation which Claims have that latest Verdict). Empty matches nothing.
   */
  claimIds?: string[] | undefined;
};

/** A piece of a highlighted text: `match` pieces are words the query matched. */
export type Segment = { text: string; match: boolean };

export type SearchResult = {
  id: string;
  createdAt: Date;
  author: "user" | "ai";
  /** The Discovery's text, with matched words marked. */
  segments: Segment[];
  reviewStatus: "unreviewed" | "kept" | "archived";
  categoryName: string;
  sourceName: string | null;
};

export type SearchPage = { results: SearchResult[]; hasMore: boolean };

/** Splits text carrying the private markers into plain and matched segments. */
export function segmentsOf(marked: string): Segment[] {
  const segments: Segment[] = [];
  for (const [index, part] of marked.split(new RegExp(`[${START}${STOP}]`)).entries()) {
    if (part) segments.push({ text: part, match: index % 2 === 1 });
  }
  return segments;
}

type SearchOptions = {
  query: string;
  filters: SearchFilters;
  /** Only these Discoveries (Retrieval asks for the rows of a merged list). */
  ids?: string[] | undefined;
  limit: number;
  offset: number;
};

/** The filter conditions, and the keyword condition when there are keywords. */
function conditionsOf(db: Database, userId: string, query: string, filters: SearchFilters) {
  const tsquery = sql`(websearch_to_tsquery('life_en', ${query}) || websearch_to_tsquery('life_fr', ${query}))`;
  const filtersOnly: Array<SQL | undefined> = [
    eq(discoveries.userId, userId),
    filters.categoryId ? eq(discoveries.categoryId, filters.categoryId) : undefined,
    filters.sourceId ? eq(discoveries.sourceId, filters.sourceId) : undefined,
    filters.reviewStatus ? eq(discoveries.reviewStatus, filters.reviewStatus) : undefined,
    filters.tag
      ? exists(
          db
            .select({ one: sql`1` })
            .from(discoveryTags)
            .innerJoin(tags, eq(discoveryTags.tagId, tags.id))
            .where(
              and(
                eq(discoveryTags.discoveryId, discoveries.id),
                eq(tags.userId, userId),
                eq(tags.name, normalizeTag(filters.tag))
              )
            )
        )
      : undefined,
    filters.claimIds
      ? exists(
          db
            .select({ one: sql`1` })
            .from(claims)
            .where(
              and(
                eq(claims.discoveryId, discoveries.id),
                eq(claims.userId, userId),
                inArray(claims.id, filters.claimIds)
              )
            )
        )
      : undefined,
  ];
  return {
    tsquery,
    filtersOnly,
    withWords: [
      ...filtersOnly,
      query ? sql`${discoveries.searchDocument} @@ ${tsquery}` : undefined,
    ],
  };
}

/** The search rows, best word match first (or newest first without keywords). */
async function searchRows(db: Database, userId: string, options: SearchOptions) {
  const { query, filters } = options;
  const { tsquery, filtersOnly, withWords } = conditionsOf(db, userId, query, filters);
  const text = sql<string>`coalesce(${discoveries.aiText}, ${captures.text}, '')`;
  const config = sql`(case coalesce(${discoveries.language}, ${users.preferredLanguage}) when 'fr' then 'life_fr' else 'life_en' end)::regconfig`;
  const marked = query
    ? sql<string>`ts_headline(${config}, ${text}, ${tsquery}, ${`StartSel=${START}, StopSel=${STOP}, HighlightAll=true`})`
    : text;
  // Rows asked for by id are shown whether or not their words match (they may be meaning matches).
  const where = options.ids
    ? and(...filtersOnly, inArray(discoveries.id, options.ids))
    : and(...withWords);
  const rows = await db
    .select({
      id: discoveries.id,
      createdAt: discoveries.createdAt,
      aiText: discoveries.aiText,
      marked,
      reviewStatus: discoveries.reviewStatus,
      categoryName: categories.name,
      sourceName: sources.name,
    })
    .from(discoveries)
    .innerJoin(captures, eq(discoveries.captureId, captures.id))
    .innerJoin(categories, eq(discoveries.categoryId, categories.id))
    .innerJoin(users, eq(discoveries.userId, users.id))
    .leftJoin(sources, eq(discoveries.sourceId, sources.id))
    .where(where)
    .orderBy(
      ...(query ? [desc(sql`ts_rank(${discoveries.searchDocument}, ${tsquery})`)] : []),
      desc(discoveries.createdAt),
      desc(discoveries.id)
    )
    .limit(options.limit)
    .offset(options.offset);
  return rows.map((row): SearchResult => ({
    id: row.id,
    createdAt: row.createdAt,
    author: row.aiText !== null ? "ai" : "user",
    segments: segmentsOf(row.marked),
    reviewStatus: row.reviewStatus,
    categoryName: row.categoryName,
    sourceName: row.sourceName,
  }));
}

/**
 * Searches the user's Discoveries (never anyone else's) by keywords and
 * filters. Keywords are matched under both the English and the French
 * dictionaries, accents removed, so "evenement" finds "événement". Without
 * keywords the filters alone apply, newest first; with them, best match first.
 */
export async function searchDiscoveries(
  { db }: { db: Database },
  userId: string,
  options: { query?: string | undefined; filters?: SearchFilters; page?: number }
): Promise<SearchPage> {
  const query = options.query?.trim() ?? "";
  const filters = options.filters ?? {};
  const page = Math.max(0, Math.floor(options.page ?? 0));
  if (filters.claimIds?.length === 0) return { results: [], hasMore: false };
  const rows = await searchRows(db, userId, {
    query,
    filters,
    limit: SEARCH_PAGE_SIZE + 1,
    offset: page * SEARCH_PAGE_SIZE,
  });
  return { results: rows.slice(0, SEARCH_PAGE_SIZE), hasMore: rows.length > SEARCH_PAGE_SIZE };
}

/**
 * For Retrieval (M3): the ids of the user's best `limit` word matches, best first.
 * `anyWord` matches Discoveries with any of the words instead of all of them, for
 * Ask My Library, whose questions are sentences.
 */
export async function rankWordMatches(
  { db }: { db: Database },
  userId: string,
  options: { query: string; filters?: SearchFilters; limit: number; anyWord?: boolean }
): Promise<string[]> {
  const words = options.query.match(/[\p{L}\p{N}]+/gu) ?? [];
  // websearch_to_tsquery reads "or" between words as OR; common words are dropped.
  const query = options.anyWord ? words.join(" or ") : options.query.trim();
  const filters = options.filters ?? {};
  if (!query || filters.claimIds?.length === 0) return [];
  const { tsquery, withWords } = conditionsOf(db, userId, query, filters);
  const rows = await db
    .select({ id: discoveries.id })
    .from(discoveries)
    .where(and(...withWords))
    .orderBy(
      desc(sql`ts_rank(${discoveries.searchDocument}, ${tsquery})`),
      desc(discoveries.createdAt),
      desc(discoveries.id)
    )
    .limit(options.limit);
  return rows.map((row) => row.id);
}

/**
 * For Retrieval (M3): the ids of the user's Discoveries that pass the filters,
 * or null when no filter is set (every Discovery passes).
 */
export async function filteredDiscoveryIds(
  { db }: { db: Database },
  userId: string,
  filters: SearchFilters
): Promise<string[] | null> {
  if (Object.values(filters).every((value) => value === undefined)) return null;
  if (filters.claimIds?.length === 0) return [];
  const { filtersOnly } = conditionsOf(db, userId, "", filters);
  const rows = await db
    .select({ id: discoveries.id })
    .from(discoveries)
    .where(and(...filtersOnly));
  return rows.map((row) => row.id);
}

/**
 * For Retrieval (M3): the search rows of some of the user's Discoveries, in the
 * order given, with the keywords highlighted where they match.
 */
export async function searchResultsFor(
  { db }: { db: Database },
  userId: string,
  ids: string[],
  query: string
): Promise<SearchResult[]> {
  if (ids.length === 0) return [];
  const rows = await searchRows(db, userId, {
    query: query.trim(),
    filters: {},
    ids,
    limit: ids.length,
    offset: 0,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
}
