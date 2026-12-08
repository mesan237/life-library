import type { Candidate, EvidenceSearch } from "../evaluation";

type Scripted = { candidates: Candidate[] } | { failed: true };

export type FakeSearch = EvidenceSearch & {
  /** Queues the next results, in order. */
  script(...results: Scripted[]): void;
  /** The queries of every search, oldest first. */
  calls: string[][];
};

/** A scripted evidence search for tests; a search with nothing scripted fails the test. */
export function createFakeSearch(): FakeSearch {
  const queue: Scripted[] = [];
  const calls: string[][] = [];
  return {
    calls,
    script(...results) {
      queue.push(...results);
    },
    search(queries, { limit }) {
      calls.push(queries);
      const next = queue.shift();
      if (!next) throw new Error("fake search: no result scripted");
      return Promise.resolve(
        "failed" in next ? { ok: false } : { ok: true, candidates: next.candidates.slice(0, limit) }
      );
    },
  };
}

/** A candidate document for tests. */
export function candidate(n: number, abstract = `Abstract of study ${String(n)}.`): Candidate {
  return {
    provider: "openalex",
    providerId: `W${String(n)}`,
    title: `Study ${String(n)}`,
    authors: ["Ada Lovelace", "Grace Hopper", "Alan Turing", "Katherine Johnson"],
    year: 2020 + n,
    venue: "Journal of Tests",
    publicationType: "article",
    abstract,
    url: `https://doi.org/10.1/${String(n)}`,
    doi: `10.1234/${String(n)}`,
  };
}
