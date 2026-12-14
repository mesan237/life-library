// Retrieval module: search by meaning (M3 ticket 02; P58; M3 spec, "Search by
// meaning"). Word matches come from Library's word search; meaning matches from
// the user's own embeddings; one list merges them. Re-exported from ./index.
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../db";
import { discoveryEmbeddings } from "../db/schema";
import {
  filteredDiscoveryIds,
  rankWordMatches,
  SEARCH_PAGE_SIZE,
  searchDiscoveries,
  searchResultsFor,
  type SearchFilters,
  type SearchResult,
} from "../library";
import { log } from "../log";
import { SIMILARITY_THRESHOLDS, type Embedder } from "./embedder";

/** Turns a search's words into an embedding, or null when it can't in time (then: words only). */
export type QueryEmbedder = (text: string) => Promise<number[] | null>;

/** How long a search waits for its query's embedding before using words only (spec decision 4). */
export const QUERY_EMBEDDING_TIMEOUT_MS = 2_000;

/** How many word and meaning matches the merged list draws from. */
export const MERGE_LIMITS = { words: 200, meaning: 50 } as const;

/** Reciprocal rank fusion constant: each list adds 1 / (60 + rank). */
const RRF_K = 60;

/** A search result, marked when only its meaning matched (UX spec §8.1). */
export type RetrievalResult = SearchResult & { closeInMeaning: boolean };

export type RetrievalPage = { results: RetrievalResult[]; hasMore: boolean };

/** An embedder in this process (PGlite, or tests), giving up after the timeout. */
export function localQueryEmbedder(
  embedder: Embedder,
  timeoutMs = QUERY_EMBEDDING_TIMEOUT_MS
): QueryEmbedder {
  return async (text) => {
    const timeout = new Promise<null>((resolve) => {
      setTimeout(() => {
        resolve(null);
      }, timeoutMs).unref();
    });
    const embedded = embedder.embed([text], "query").then(([vector]) => vector ?? null);
    return Promise.race([embedded.catch(() => null), timeout]);
  };
}

/** The worker's embedding endpoint over the private network (P56), giving up after the timeout. */
export function remoteQueryEmbedder(
  { url, secret }: { url: string; secret: string },
  timeoutMs = QUERY_EMBEDDING_TIMEOUT_MS
): QueryEmbedder {
  return async (text) => {
    try {
      const response = await fetch(new URL("/embed", url), {
        method: "POST",
        headers: { "content-type": "application/json", "x-embeddings-secret": secret },
        body: JSON.stringify({ texts: [text], kind: "query" }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        log.warn("retrieval.query_embedding_failed", { status: response.status });
        return null;
      }
      const body = (await response.json()) as { vectors?: unknown };
      const [vector] = Array.isArray(body.vectors) ? body.vectors : [];
      return Array.isArray(vector) && vector.every((value) => typeof value === "number")
        ? vector
        : null;
    } catch (error) {
      log.warn("retrieval.query_embedding_failed", {
        category: error instanceof Error ? error.name : "unknown",
      });
      return null;
    }
  };
}

/** The user's Discoveries closest to `vector`, best first, at or above `threshold`. */
export async function closestDiscoveries(
  db: Database,
  userId: string,
  vector: number[],
  options: { limit: number; threshold: number; among?: string[] | null; except?: string }
): Promise<Array<{ id: string; similarity: number }>> {
  if (options.among?.length === 0) return [];
  // Exact comparison over this user's rows only (spec decision 2).
  // A double precision value: a number with most drivers, a string with some.
  const distance = sql<
    number | string
  >`${discoveryEmbeddings.embedding} <=> ${JSON.stringify(vector)}::vector`;
  const rows = await db
    .select({ id: discoveryEmbeddings.discoveryId, distance })
    .from(discoveryEmbeddings)
    .where(
      and(
        eq(discoveryEmbeddings.userId, userId),
        options.among ? inArray(discoveryEmbeddings.discoveryId, options.among) : undefined,
        options.except ? sql`${discoveryEmbeddings.discoveryId} <> ${options.except}` : undefined
      )
    )
    .orderBy(asc(distance))
    .limit(options.limit);
  return rows
    .map((row) => ({ id: row.id, similarity: 1 - Number(row.distance) }))
    .filter((row) => row.similarity >= options.threshold);
}

/**
 * The user's Discoveries for a query, best first, by words and meaning merged
 * (reciprocal rank fusion), or by words only when `embedQuery` is null or fails.
 */
export async function rankDiscoveries(
  { db, embedQuery }: { db: Database; embedQuery: QueryEmbedder | null },
  userId: string,
  query: string,
  options: { filters?: SearchFilters; anyWord?: boolean } = {}
): Promise<{ ids: string[]; wordMatches: Set<string>; byMeaning: boolean }> {
  const filters = options.filters ?? {};
  const vector = embedQuery ? await embedQuery(query) : null;
  const [words, among] = await Promise.all([
    rankWordMatches({ db }, userId, {
      query,
      filters,
      limit: MERGE_LIMITS.words,
      anyWord: options.anyWord ?? false,
    }),
    vector ? filteredDiscoveryIds({ db }, userId, filters) : Promise.resolve(null),
  ]);
  const meaning = vector
    ? await closestDiscoveries(db, userId, vector, {
        limit: MERGE_LIMITS.meaning,
        threshold: SIMILARITY_THRESHOLDS.search,
        among,
      })
    : [];
  // Reciprocal rank fusion: a Discovery high in either list comes first.
  const score = new Map<string, number>();
  const add = (ids: string[]) => {
    for (const [rank, id] of ids.entries())
      score.set(id, (score.get(id) ?? 0) + 1 / (RRF_K + rank + 1));
  };
  add(words);
  add(meaning.map((match) => match.id));
  return {
    ids: [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id),
    wordMatches: new Set(words),
    byMeaning: vector !== null,
  };
}

/**
 * Searches the user's Discoveries by words and meaning, in one list (P58). With
 * no keywords, no embedder, or no embedding in time, it is the M1 word search.
 */
export async function searchLibrary(
  { db, embedQuery }: { db: Database; embedQuery: QueryEmbedder | null },
  userId: string,
  options: { query: string; filters?: SearchFilters; page?: number }
): Promise<RetrievalPage & { byMeaning: boolean }> {
  const query = options.query.trim();
  const filters = options.filters ?? {};
  const page = Math.max(0, Math.floor(options.page ?? 0));
  const wordsOnly = async () => {
    const found = await searchDiscoveries({ db }, userId, { query, filters, page });
    return {
      results: found.results.map((result) => ({ ...result, closeInMeaning: false })),
      hasMore: found.hasMore,
      byMeaning: false,
    };
  };
  if (!query || !embedQuery) return wordsOnly();
  const ranked = await rankDiscoveries({ db, embedQuery }, userId, query, { filters });
  if (!ranked.byMeaning) return wordsOnly();
  const merged = ranked.ids;
  const wordSet = ranked.wordMatches;
  const ids = merged.slice(page * SEARCH_PAGE_SIZE, (page + 1) * SEARCH_PAGE_SIZE);
  const rows = await searchResultsFor({ db }, userId, ids, query);
  return {
    results: rows.map((row) => ({ ...row, closeInMeaning: !wordSet.has(row.id) })),
    hasMore: merged.length > (page + 1) * SEARCH_PAGE_SIZE,
    byMeaning: true,
  };
}
