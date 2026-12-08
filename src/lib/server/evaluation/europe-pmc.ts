// Europe PMC adapter for the Evidence search port (ADR 0005). No key needed.
// Response shape confirmed with a live call on 2026-12-08 (fixtures/europe-pmc-search.json).
import {
  normalizeDoi,
  plainText,
  searchTerms,
  type Candidate,
  type EvidenceSearch,
} from "./search";

type EuropePmcResult = {
  id?: string;
  source?: string;
  pmid?: string;
  doi?: string;
  title?: string;
  authorString?: string;
  authorList?: { author?: Array<{ fullName?: string; collectiveName?: string }> };
  journalInfo?: { journal?: { title?: string } };
  pubYear?: string;
  abstractText?: string;
  pubTypeList?: { pubType?: string[] };
};

function toCandidate(result: EuropePmcResult): Candidate | null {
  const id = result.id;
  const source = result.source;
  const title = plainText(result.title);
  const abstract = plainText(result.abstractText);
  if (!id || !source || !title || !abstract) return null;
  const doi = normalizeDoi(result.doi);
  const authors =
    result.authorList?.author
      ?.map((author) => (author.fullName ?? author.collectiveName ?? "").trim())
      .filter(Boolean) ??
    (result.authorString ?? "").replace(/\.$/, "").split(", ").filter(Boolean);
  const year = Number.parseInt(result.pubYear ?? "", 10);
  return {
    provider: "europepmc",
    providerId: `${source}:${id}`,
    title: title.replace(/\.$/, ""),
    authors,
    year: Number.isFinite(year) ? year : null,
    venue: result.journalInfo?.journal?.title ?? null,
    publicationType: result.pubTypeList?.pubType?.[0] ?? null,
    abstract,
    url: doi ? `https://doi.org/${doi}` : `https://europepmc.org/article/${source}/${id}`,
    doi,
  };
}

/**
 * Searches Europe PMC for records with an abstract. One request per query,
 * results merged in query order and de-duplicated. Sends only the queries.
 */
export function createEuropePmcSearch(
  options: { fetch?: typeof fetch; timeoutMs?: number } = {}
): EvidenceSearch {
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;

  async function query(text: string, limit: number): Promise<Candidate[] | null> {
    const terms = searchTerms(text);
    if (!terms) return [];
    const url = new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
    url.searchParams.set("query", `(${terms}) AND HAS_ABSTRACT:Y`);
    url.searchParams.set("format", "json");
    url.searchParams.set("resultType", "core");
    url.searchParams.set("pageSize", String(limit));
    try {
      const response = await doFetch(url, {
        headers: { "User-Agent": "LifeLibrary/1.0", Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return null;
      const body = (await response.json()) as { resultList?: { result?: EuropePmcResult[] } };
      return (body.resultList?.result ?? [])
        .map(toCandidate)
        .filter((candidate) => candidate !== null);
    } catch {
      return null;
    }
  }

  return {
    async search(queries, { limit }) {
      const results = await Promise.all(queries.map((text) => query(text, limit)));
      if (results.length > 0 && results.every((result) => result === null)) return { ok: false };
      return { ok: true, candidates: results.flatMap((result) => result ?? []) };
    },
  };
}
