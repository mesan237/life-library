// Evidence search port (M1 spec, "Ports to the outside world"; ADR 0005): given
// search queries, returns candidate documents. Production: OpenAlex.

export type Candidate = {
  provider: string;
  /** Stable id at the provider, e.g. an OpenAlex work id. */
  providerId: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  publicationType: string | null;
  abstract: string;
  /** The provider's page for the document. */
  url: string;
};

/**
 * `failed` means every query failed (a timeout, a 5xx, a rate limit or the daily
 * budget). One query failing is not an error: the others' results are used.
 */
export type SearchResult = { ok: true; candidates: Candidate[] } | { ok: false };

export type EvidenceSearch = {
  search(queries: string[], options: { limit: number }): Promise<SearchResult>;
};

/** Rebuilds an abstract from OpenAlex's inverted index (word → positions). */
export function abstractFromInvertedIndex(index: Record<string, number[]> | null | undefined) {
  if (!index) return "";
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const position of positions) words[position] = word;
  }
  // flat() drops the holes left by positions the index skips.
  return words.flat().join(" ");
}

/** The value if it is an http(s) address, which is safe to show as a link. */
function webAddress(value: string | null | undefined): string | null {
  if (!value || !URL.canParse(value)) return null;
  const { protocol } = new URL(value);
  return protocol === "https:" || protocol === "http:" ? value : null;
}

type OpenAlexWork = {
  id?: string;
  title?: string | null;
  display_name?: string | null;
  publication_year?: number | null;
  type?: string | null;
  doi?: string | null;
  authorships?: Array<{ author?: { display_name?: string | null } | null }>;
  primary_location?: {
    landing_page_url?: string | null;
    source?: { display_name?: string | null } | null;
  } | null;
  abstract_inverted_index?: Record<string, number[]> | null;
};

const SELECT = [
  "id",
  "title",
  "display_name",
  "publication_year",
  "type",
  "doi",
  "authorships",
  "primary_location",
  "abstract_inverted_index",
].join(",");

/**
 * The OpenAlex adapter. Each query searches titles and abstracts of works that
 * have an abstract; results are merged in order and de-duplicated by work id.
 * Sends only the queries, never user details (a generic User-Agent).
 */
export function createOpenAlexSearch(options: {
  apiKey?: string | undefined;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): EvidenceSearch {
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;

  async function query(text: string, limit: number): Promise<OpenAlexWork[] | null> {
    // Commas separate OpenAlex filters, so they cannot appear inside a filter value.
    const terms = text.replace(/[,:|]/g, " ").replace(/\s+/g, " ").trim();
    if (!terms) return [];
    const url = new URL("https://api.openalex.org/works");
    url.searchParams.set("filter", `title_and_abstract.search:${terms},has_abstract:true`);
    url.searchParams.set("per_page", String(limit));
    url.searchParams.set("select", SELECT);
    if (options.apiKey) url.searchParams.set("api_key", options.apiKey);
    try {
      const response = await doFetch(url, {
        headers: { "User-Agent": "LifeLibrary/1.0", Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return null;
      const body = (await response.json()) as { results?: OpenAlexWork[] };
      return body.results ?? [];
    } catch {
      return null;
    }
  }

  return {
    async search(queries, { limit }) {
      const results = await Promise.all(queries.map((text) => query(text, limit)));
      if (results.length > 0 && results.every((result) => result === null)) return { ok: false };
      const seen = new Set<string>();
      const candidates: Candidate[] = [];
      // Round-robin over the queries, so each contributes its best matches first.
      const lists = results.map((result) => result ?? []);
      const longest = Math.max(0, ...lists.map((list) => list.length));
      const merged: OpenAlexWork[] = [];
      for (let rank = 0; rank < longest; rank++) {
        for (const list of lists) {
          const work = list[rank];
          if (work) merged.push(work);
        }
      }
      for (const work of merged) {
        const id = work.id ?? "";
        const title = (work.title ?? work.display_name ?? "").trim();
        const abstract = abstractFromInvertedIndex(work.abstract_inverted_index);
        if (!id || !title || !abstract || seen.has(id)) continue;
        seen.add(id);
        candidates.push({
          provider: "openalex",
          providerId: id.replace("https://openalex.org/", ""),
          title,
          authors: (work.authorships ?? [])
            .map((authorship) => authorship.author?.display_name?.trim() ?? "")
            .filter(Boolean),
          year: work.publication_year ?? null,
          venue: work.primary_location?.source?.display_name ?? null,
          publicationType: work.type ?? null,
          abstract,
          url: webAddress(work.primary_location?.landing_page_url) ?? webAddress(work.doi) ?? id,
        });
        if (candidates.length === limit) break;
      }
      return { ok: true, candidates };
    },
  };
}
