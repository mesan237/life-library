// PubMed (NCBI E-utilities) adapter for the Evidence search port (ADR 0005).
// Shapes and the 3 requests/s limit (`X-Ratelimit-Limit: 3` without a key) were
// confirmed with live calls on 2026-12-08 (fixtures/pubmed-*.{json,xml}).
import { XMLParser } from "fast-xml-parser";
import {
  normalizeDoi,
  plainText,
  searchTerms,
  type Candidate,
  type EvidenceSearch,
} from "./search";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";

export type RateLimiter = { wait(): Promise<void> };

/**
 * Spaces calls at least `intervalMs` apart, in the order they asked. One
 * limiter per process keeps every Evaluation under the provider's limit.
 */
export function createRateLimiter(
  intervalMs: number,
  {
    now = () => Date.now(),
    sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  }: { now?: () => number; sleep?: (ms: number) => Promise<void> } = {}
): RateLimiter {
  let next = 0;
  return {
    wait() {
      const current = now();
      const slot = Math.max(current, next);
      next = slot + intervalMs;
      return slot > current ? sleep(slot - current) : Promise.resolve();
    },
  };
}

type Text = string | { "#text"?: string; "@_Label"?: string } | undefined;

type PubmedArticle = {
  MedlineCitation?: {
    PMID?: Text;
    Article?: {
      ArticleTitle?: Text;
      Abstract?: { AbstractText?: Text[] };
      AuthorList?: {
        Author?: Array<{ LastName?: string; ForeName?: string; CollectiveName?: Text }>;
      };
      Journal?: {
        Title?: string;
        JournalIssue?: { PubDate?: { Year?: string; MedlineDate?: string } };
      };
      PublicationTypeList?: { PublicationType?: Text[] };
      ELocationID?: Array<{ "#text"?: string; "@_EIdType"?: string }>;
    };
  };
  PubmedData?: { ArticleIdList?: { ArticleId?: Array<{ "#text"?: string; "@_IdType"?: string }> } };
};

function text(value: Text): string {
  if (value === undefined) return "";
  return typeof value === "string" ? value : (value["#text"] ?? "");
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  // Keep every value as written: ids such as PMIDs must not become numbers.
  parseTagValue: false,
  // Titles and abstracts can hold inline markup (<i>, <sup>…): keep it raw, strip it after.
  stopNodes: ["*.ArticleTitle", "*.AbstractText"],
  isArray: (name) =>
    [
      "PubmedArticle",
      "AbstractText",
      "Author",
      "PublicationType",
      "ELocationID",
      "ArticleId",
    ].includes(name),
});

/** Candidates from an efetch XML response; null if it is not a PubMed article set. */
export function parsePubmedArticles(xml: string): Candidate[] | null {
  const parsed = parser.parse(xml) as {
    PubmedArticleSet?: { PubmedArticle?: PubmedArticle[] } | "";
  };
  if (parsed.PubmedArticleSet === undefined) return null;
  const articles =
    parsed.PubmedArticleSet === "" ? [] : (parsed.PubmedArticleSet.PubmedArticle ?? []);
  const candidates: Candidate[] = [];
  for (const article of articles) {
    const citation = article.MedlineCitation;
    const pmid = text(citation?.PMID).trim();
    const title = plainText(text(citation?.Article?.ArticleTitle)).replace(/\.$/, "");
    // Structured abstracts keep their labels: "BACKGROUND: … METHODS: …".
    const abstract = (citation?.Article?.Abstract?.AbstractText ?? [])
      .map((part) => {
        const label = typeof part === "object" ? part["@_Label"] : undefined;
        const body = plainText(text(part));
        return label ? `${label}: ${body}` : body;
      })
      .filter(Boolean)
      .join(" ");
    if (!pmid || !title || !abstract) continue;
    const doi = normalizeDoi(
      article.PubmedData?.ArticleIdList?.ArticleId?.find((id) => id["@_IdType"] === "doi")?.[
        "#text"
      ] ?? citation?.Article?.ELocationID?.find((id) => id["@_EIdType"] === "doi")?.["#text"]
    );
    const pubDate = citation?.Article?.Journal?.JournalIssue?.PubDate;
    const year = Number.parseInt(pubDate?.Year ?? pubDate?.MedlineDate ?? "", 10);
    candidates.push({
      provider: "pubmed",
      providerId: pmid,
      title,
      authors: (citation?.Article?.AuthorList?.Author ?? [])
        .map((author) =>
          author.LastName
            ? [author.ForeName, author.LastName].filter(Boolean).join(" ")
            : plainText(text(author.CollectiveName))
        )
        .filter(Boolean),
      year: Number.isFinite(year) ? year : null,
      venue: citation?.Article?.Journal?.Title ?? null,
      publicationType:
        plainText(text(citation?.Article?.PublicationTypeList?.PublicationType?.[0])) || null,
      abstract,
      url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      doi,
    });
  }
  return candidates;
}

/**
 * Searches PubMed for records with an abstract: one esearch per query, then one
 * efetch for every id found. Every request waits for the rate limiter. Sends
 * only the queries and a tool name (no email or other user detail).
 */
export function createPubmedSearch(
  options: {
    apiKey?: string | undefined;
    fetch?: typeof fetch;
    timeoutMs?: number;
    limiter?: RateLimiter;
  } = {}
): EvidenceSearch {
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;
  // 3 requests/s without a key, 10/s with one; a little slower than the limit.
  const limiter = options.limiter ?? createRateLimiter(options.apiKey ? 110 : 350);

  async function get(path: string, params: Record<string, string>): Promise<Response | null> {
    const url = new URL(`${EUTILS}/${path}`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    url.searchParams.set("tool", "LifeLibrary");
    if (options.apiKey) url.searchParams.set("api_key", options.apiKey);
    await limiter.wait();
    try {
      const response = await doFetch(url, {
        headers: { "User-Agent": "LifeLibrary/1.0" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      return response.ok ? response : null;
    } catch {
      return null;
    }
  }

  async function ids(query: string, limit: number): Promise<string[] | null> {
    const terms = searchTerms(query);
    if (!terms) return [];
    const response = await get("esearch.fcgi", {
      db: "pubmed",
      term: `${terms} AND hasabstract`,
      retmax: String(limit),
      retmode: "json",
    });
    if (!response) return null;
    try {
      const body = (await response.json()) as { esearchresult?: { idlist?: string[] } };
      return body.esearchresult?.idlist ?? null;
    } catch {
      return null;
    }
  }

  return {
    async search(queries, { limit }) {
      const found: Array<string[] | null> = [];
      for (const query of queries) found.push(await ids(query, limit));
      if (found.length > 0 && found.every((list) => list === null)) return { ok: false };
      // Round-robin over the queries, so each contributes its best matches first.
      const unique: string[] = [];
      const longest = Math.max(0, ...found.map((list) => list?.length ?? 0));
      for (let rank = 0; rank < longest; rank++) {
        for (const list of found) {
          const id = list?.[rank];
          if (id && !unique.includes(id)) unique.push(id);
        }
      }
      const wanted = unique.slice(0, limit);
      if (wanted.length === 0) return { ok: true, candidates: [] };
      const response = await get("efetch.fcgi", {
        db: "pubmed",
        id: wanted.join(","),
        retmode: "xml",
      });
      const candidates = response ? parsePubmedArticles(await response.text()) : null;
      if (!candidates) return { ok: false };
      // efetch does not keep the order asked for.
      candidates.sort((a, b) => wanted.indexOf(a.providerId) - wanted.indexOf(b.providerId));
      return { ok: true, candidates };
    },
  };
}
