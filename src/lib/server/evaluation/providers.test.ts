// Adapter tests against responses recorded from the live APIs on 2026-12-08
// (abstracts shortened). No test here touches the network.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { candidate } from "../testing/fake-search";
import {
  combineSearches,
  createEuropePmcSearch,
  createOpenAlexSearch,
  createPubmedSearch,
  createRateLimiter,
  normalizeDoi,
  plainText,
  searchTerms,
  type EvidenceSearch,
} from "./index";

const FIXTURES = join(import.meta.dirname, "fixtures");
const fixture = (name: string) => readFileSync(join(FIXTURES, name), "utf8");

/** A fetch that answers from `respond` and records every URL asked for. */
function recordingFetch(respond: (url: URL) => Response | "network-error") {
  const urls: URL[] = [];
  const fake = (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input);
    urls.push(url);
    const response = respond(url);
    return response === "network-error"
      ? Promise.reject(new TypeError("fetch failed"))
      : Promise.resolve(response);
  };
  return { fetch: fake, urls };
}

const noWait = { wait: () => Promise.resolve() };

describe("helpers", () => {
  it("normalises DOIs", () => {
    expect(normalizeDoi("https://doi.org/10.1016/J.ENVPOL.2026.129546")).toBe(
      "10.1016/j.envpol.2026.129546"
    );
    expect(normalizeDoi("10.1080/24733938.2026.2741064")).toBe("10.1080/24733938.2026.2741064");
    expect(normalizeDoi("not a doi")).toBeNull();
    expect(normalizeDoi(null)).toBeNull();
  });

  it("strips markup and decodes entities", () => {
    expect(plainText("<h4>Background</h4>Mg<sup>2+</sup> &amp; sleep&#46;")).toBe(
      "Background Mg2+ & sleep."
    );
  });

  it("keeps search syntax out of queries", () => {
    expect(searchTerms('magnesium" OR (sleep) AND x:y, latency')).toBe(
      "magnesium OR sleep AND x y latency"
    );
    expect(searchTerms("sommeil et magnésium")).toBe("sommeil et magnésium");
  });
});

describe("Europe PMC adapter", () => {
  it("maps recorded results to candidates", async () => {
    const { fetch, urls } = recordingFetch(() => new Response(fixture("europe-pmc-search.json")));
    const result = await createEuropePmcSearch({ fetch }).search(["magnesium sleep latency"], {
      limit: 10,
    });
    expect(result.ok && result.candidates.map((c) => c.providerId)).toEqual([
      "MED:43025787",
      "MED:42898318",
    ]);
    const first = result.ok ? result.candidates[0] : undefined;
    expect(first).toMatchObject({
      provider: "europepmc",
      title:
        "Prenatal Exposure to Heavy Metal(loid)s and Essential Elements and Infant Sleep: A Metabolome-Wide Analysis in the Shanghai Birth Cohort",
      authors: ["Wu R", "Zhang T", "Xie M", "He X", "Ouyang F"],
      year: 2027,
      venue: "Environmental pollution (Barking, Essex : 1987)",
      url: "https://doi.org/10.1016/j.envpol.2026.129546",
      doi: "10.1016/j.envpol.2026.129546",
    });
    expect(first?.abstract).toMatch(/^Background Prenatal exposure/);
    expect(first?.abstract).not.toContain("<");
    expect(urls[0]?.searchParams.get("query")).toBe("(magnesium sleep latency) AND HAS_ABSTRACT:Y");
    expect(urls[0]?.searchParams.get("pageSize")).toBe("10");
  });

  it("uses the queries that worked, and fails only when every query failed", async () => {
    const some = recordingFetch((url) =>
      url.searchParams.get("query")?.includes("bad")
        ? new Response("busy", { status: 503 })
        : new Response(fixture("europe-pmc-search.json"))
    );
    expect((await createEuropePmcSearch(some).search(["good", "bad"], { limit: 10 })).ok).toBe(
      true
    );
    const none = recordingFetch(() => "network-error");
    expect(await createEuropePmcSearch(none).search(["bad"], { limit: 10 })).toEqual({ ok: false });
  });
});

describe("PubMed adapter", () => {
  function pubmed(respond?: (url: URL) => Response | "network-error") {
    const recorded = recordingFetch(
      respond ??
        ((url) =>
          url.pathname.endsWith("esearch.fcgi")
            ? new Response(fixture("pubmed-esearch.json"))
            : new Response(fixture("pubmed-efetch.xml")))
    );
    let waits = 0;
    const search = createPubmedSearch({
      fetch: recorded.fetch,
      limiter: {
        wait: () => {
          waits++;
          return Promise.resolve();
        },
      },
    });
    return { search, urls: recorded.urls, waits: () => waits };
  }

  it("searches, then fetches every record once, and maps them to candidates", async () => {
    const { search, urls, waits } = pubmed();
    const result = await search.search(["magnesium sleep latency", "sleep quality"], { limit: 10 });

    // One esearch per query, one efetch; each waited for the rate limiter.
    expect(urls.map((url) => url.pathname.split("/").at(-1))).toEqual([
      "esearch.fcgi",
      "esearch.fcgi",
      "efetch.fcgi",
    ]);
    expect(waits()).toBe(3);
    expect(urls[0]?.searchParams.get("term")).toBe("magnesium sleep latency AND hasabstract");
    expect(urls[2]?.searchParams.get("id")).toBe("43025787,42836311");
    expect(urls[0]?.searchParams.get("tool")).toBe("LifeLibrary");
    expect(urls.every((url) => !url.searchParams.has("email"))).toBe(true);

    expect(result.ok && result.candidates.map((c) => c.providerId)).toEqual([
      "43025787",
      "42836311",
    ]);
    const [first, second] = result.ok ? result.candidates : [];
    expect(first).toMatchObject({
      provider: "pubmed",
      authors: expect.arrayContaining(["Ruisi Wu", "Shanghai Birth Cohort"]) as string[],
      year: 2027,
      publicationType: "Journal Article",
      url: "https://pubmed.ncbi.nlm.nih.gov/43025787/",
      doi: "10.1016/j.envpol.2026.129546",
    });
    // A structured abstract keeps its section labels.
    expect(first?.abstract).toMatch(/^BACKGROUND: Prenatal exposure.* METHODS: .* RESULTS: /);
    expect(second).toMatchObject({
      title:
        "Individual effects of a nutritional supplementation blend on sleep in professional under-17 footballers: a replicate crossover trial",
      authors: [
        "Thomas G Jackson",
        "Valter Di Salvo",
        "Lloyd J F Parker",
        "Theofanis Tzatzakis",
        "Greg Atkinson",
        "Lorenzo Lolli",
      ],
      venue: "Science & medicine in football",
      doi: "10.1080/24733938.2026.2741064",
    });
  });

  it("makes no efetch when nothing was found", async () => {
    const { search, urls } = pubmed(() =>
      Response.json({ esearchresult: { count: "0", idlist: [] } })
    );
    expect(await search.search(["nothing"], { limit: 10 })).toEqual({ ok: true, candidates: [] });
    expect(urls).toHaveLength(1);
  });

  it("fails when every search failed, or when the records cannot be fetched", async () => {
    const limited = pubmed(() =>
      Response.json({ error: "API rate limit exceeded" }, { status: 429 })
    );
    expect(await limited.search.search(["a", "b"], { limit: 10 })).toEqual({ ok: false });

    const broken = pubmed((url) =>
      url.pathname.endsWith("esearch.fcgi")
        ? new Response(fixture("pubmed-esearch.json"))
        : new Response(
            "<eFetchResult><ERROR>Supplied id parameter is empty.</ERROR></eFetchResult>"
          )
    );
    expect(await broken.search.search(["a"], { limit: 10 })).toEqual({ ok: false });
  });

  it("keeps requests apart to respect the rate limit", async () => {
    let now = 1_000;
    const slept: number[] = [];
    const limiter = createRateLimiter(350, {
      now: () => now,
      sleep: (ms) => {
        slept.push(ms);
        return Promise.resolve();
      },
    });
    await Promise.all([limiter.wait(), limiter.wait(), limiter.wait()]);
    expect(slept).toEqual([350, 700]);
    now += 2_000;
    await limiter.wait();
    expect(slept).toEqual([350, 700]);
  });
});

describe("OpenAlex adapter, recorded response", () => {
  it("maps recorded works to candidates", async () => {
    const { fetch } = recordingFetch(() => new Response(fixture("openalex-works.json")));
    const result = await createOpenAlexSearch({ fetch }).search(["magnesium sleep latency"], {
      limit: 10,
    });
    expect(result.ok && result.candidates.map((c) => [c.providerId, c.doi])).toEqual([
      ["W7236933779", null],
      ["W2601734843", "10.1200/jco.2017.35.5_suppl.175"],
    ]);
  });
});

describe("combined search", () => {
  const recorded = (name: string): EvidenceSearch =>
    name === "europepmc"
      ? createEuropePmcSearch(recordingFetch(() => new Response(fixture("europe-pmc-search.json"))))
      : createPubmedSearch({
          ...recordingFetch((url) =>
            url.pathname.endsWith("esearch.fcgi")
              ? new Response(fixture("pubmed-esearch.json"))
              : new Response(fixture("pubmed-efetch.xml"))
          ),
          limiter: noWait,
        });
  const failing: EvidenceSearch = { search: () => Promise.resolve({ ok: false }) };
  const throwing: EvidenceSearch = { search: () => Promise.reject(new Error("boom")) };

  it("merges providers in turn and de-duplicates by DOI", async () => {
    const result = await combineSearches([recorded("europepmc"), recorded("pubmed")]).search(
      ["magnesium sleep latency"],
      { limit: 10 }
    );
    // The Shanghai cohort study is in both, with the same DOI: kept once, from Europe PMC.
    expect(result.ok && result.candidates.map((c) => `${c.provider}:${c.providerId}`)).toEqual([
      "europepmc:MED:43025787",
      "europepmc:MED:42898318",
      "pubmed:42836311",
    ]);
  });

  it("keeps at most the limit", async () => {
    const many: EvidenceSearch = {
      search: () =>
        Promise.resolve({
          ok: true,
          candidates: Array.from({ length: 8 }, (_, i) => candidate(i + 1)),
        }),
    };
    const others: EvidenceSearch = {
      search: () =>
        Promise.resolve({
          ok: true,
          candidates: Array.from({ length: 8 }, (_, i) => ({
            ...candidate(i + 100),
            provider: "other",
          })),
        }),
    };
    const result = await combineSearches([many, others]).search(["q"], { limit: 10 });
    expect(result.ok && result.candidates).toHaveLength(10);
  });

  it("uses the providers that worked, and fails only when all failed", async () => {
    const some = await combineSearches([failing, throwing, recorded("europepmc")]).search(["q"], {
      limit: 10,
    });
    expect(some.ok && some.candidates).toHaveLength(2);
    expect(await combineSearches([failing, throwing]).search(["q"], { limit: 10 })).toEqual({
      ok: false,
    });
  });
});
