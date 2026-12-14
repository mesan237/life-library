// Retrieval module: Related Discoveries (M3 ticket 03; P59; M3 spec, "Related
// Discoveries"). The user's own Discoveries closest in meaning to one of them,
// from stored embeddings only: no AI provider call. Re-exported from ./index.
import { and, eq } from "drizzle-orm";
import type { Database } from "../db";
import { discoveryEmbeddings } from "../db/schema";
import { searchResultsFor, type SearchResult } from "../library";
import { SIMILARITY_THRESHOLDS } from "./embedder";
import { closestDiscoveries } from "./search";

/** How many Related Discoveries a Discovery shows at most (P59). */
export const RELATED_LIMIT = 5;

/**
 * Up to 5 of the user's other Discoveries closest to this one, best first, at or
 * above the related threshold. Empty when the Discovery has no embedding yet,
 * isn't the user's, or nothing is close enough.
 */
export async function relatedDiscoveries(
  { db }: { db: Database },
  userId: string,
  discoveryId: string
): Promise<SearchResult[]> {
  const [own] = await db
    .select({ embedding: discoveryEmbeddings.embedding })
    .from(discoveryEmbeddings)
    .where(
      and(eq(discoveryEmbeddings.userId, userId), eq(discoveryEmbeddings.discoveryId, discoveryId))
    );
  if (!own) return [];
  const closest = await closestDiscoveries(db, userId, own.embedding, {
    limit: RELATED_LIMIT,
    threshold: SIMILARITY_THRESHOLDS.related,
    except: discoveryId,
  });
  return searchResultsFor(
    { db },
    userId,
    closest.map((match) => match.id),
    ""
  );
}
