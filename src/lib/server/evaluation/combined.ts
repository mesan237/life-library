// Searches several evidence providers at once (ticket 13): OpenAlex, Europe PMC
// and PubMed in production.
import type { Candidate, EvidenceSearch } from "./search";

/**
 * Runs every provider in parallel and merges their candidates: interleaved so
 * each provider contributes its best matches, de-duplicated by DOI when there
 * is one (else by provider and id), at most `limit`. One provider failing is
 * not an error; the search fails only when every provider failed.
 */
export function combineSearches(providers: EvidenceSearch[]): EvidenceSearch {
  return {
    async search(queries, options) {
      const results = await Promise.all(
        providers.map((provider) =>
          provider.search(queries, options).catch(() => ({ ok: false }) as const)
        )
      );
      const lists = results.flatMap((result) => (result.ok ? [result.candidates] : []));
      if (lists.length === 0) return { ok: false };

      const seen = new Set<string>();
      const merged: Candidate[] = [];
      const longest = Math.max(0, ...lists.map((list) => list.length));
      for (let rank = 0; rank < longest && merged.length < options.limit; rank++) {
        for (const list of lists) {
          const candidate = list[rank];
          if (!candidate) continue;
          const keys = [`id:${candidate.provider}:${candidate.providerId}`];
          if (candidate.doi) keys.push(`doi:${candidate.doi}`);
          if (keys.some((key) => seen.has(key))) continue;
          for (const key of keys) seen.add(key);
          merged.push(candidate);
          if (merged.length === options.limit) break;
        }
      }
      return { ok: true, candidates: merged };
    },
  };
}
