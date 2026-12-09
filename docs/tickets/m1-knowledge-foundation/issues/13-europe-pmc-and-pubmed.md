# 13: Europe PMC and PubMed

Status: ready-for-agent
Blocked by: 12

Spec: [M1 spec](../spec.md) "Ports to the outside world"; [ADR 0005](../../../adr/0005-m1-evidence-from-scholarly-sources-only.md); [AI spec](../../../AI_SPEC.md) §4.

## What to build

Evaluations search Europe PMC and PubMed as well as OpenAlex, so more Claims find relevant research, including French-language records. If one provider fails, the others' results are still used.

## Acceptance criteria

- [x] Europe PMC and PubMed adapters implement the Evidence search port.
- [x] Results from all providers are merged and de-duplicated (by DOI when available), keeping at most 10 candidates.
- [x] One provider failing is not an error; all providers failing fails the Evaluation with `evidence_search_error` (retried automatically).
- [x] PubMed requests respect its rate limit.
- [x] Adapter tests run against recorded fixtures, not live APIs.

## Comments

**2026-12-08, implementation notes**

- **Three providers, one search:** `createEvidenceSearch` combines OpenAlex, Europe PMC and PubMed (`combineSearches`). They run in parallel. Results are interleaved so each provider contributes its best matches, de-duplicated by DOI when there is one (otherwise by provider and id), and capped at 10. A provider that fails or throws is ignored; only all three failing gives `evidence_search_error`, which is retried after 30 s, 2 min and 10 min (ticket 12).
- **Shapes checked against the live APIs (2026-12-08)**, since the research could not read either provider's documentation:
  - Europe PMC: `resultList.result[]` with `title`, `authorList`/`authorString`, `pubYear` (text), `journalInfo.journal.title`, `doi`, `pmid`, and an `abstractText` containing HTML (`<h4>Background</h4>…`).
  - PubMed: `esearch` returns `esearchresult.idlist`, and `efetch` XML has `PMID`, `ArticleTitle`, a possibly structured `AbstractText` (labels kept: "BACKGROUND: … METHODS: …"), authors, `Journal/Title`, `PubDate/Year` and `ArticleId IdType="doi"`.
  - An unauthenticated PubMed call returned `X-Ratelimit-Limit: 3`.
  - Europe PMC once took over 60 s to answer, so every provider call has a 15 s timeout.
- **Europe PMC adapter:** `query=(<terms>) AND HAS_ABSTRACT:Y`, `resultType=core`, one request per query, no key. The link is the DOI page when there is one, otherwise the Europe PMC record.
- **PubMed adapter:** one `esearch` per query (`<terms> AND hasabstract`), then a single `efetch` for every id found, so at most 4 requests per Claim, made one after another. A per-process rate limiter keeps requests at least 350 ms apart, or 110 ms with an optional `NCBI_API_KEY`. Only `tool=LifeLibrary` is sent; no email or other user detail. XML is parsed with `fast-xml-parser` (new dependency) with `parseTagValue: false`, so ids such as PMIDs stay text. Titles and abstracts are kept raw and their inline markup stripped.
- **Queries are reduced to letters, digits, spaces and hyphens** before they reach any provider's query syntax (`searchTerms`), so a model-written query cannot inject operators. OpenAlex keeps its own comma handling.
- **`Candidate` has a normalised `doi`** (lower-case, no `https://doi.org/` prefix, must look like `10.NNNN/…`).
- **Fixtures:** `src/lib/server/evaluation/fixtures/` holds responses recorded from each live API on 2026-12-08, with every abstract shortened to a brief excerpt because abstracts stay under publisher copyright. The adapter tests use them through a fake `fetch`; no test touches the network. The recorded Europe PMC and PubMed responses both contain the Shanghai Birth Cohort study (PMID 43025787) under different ids, and the combined-search test checks it is kept once through its DOI.
- **Logs:** `evaluation.completed` now records where candidates came from, e.g. `providers: "openalex:5,europepmc:4,pubmed:1"` (counts only, no content).
- **Tests:** Vitest's per-test timeout is raised to 15 s, for the same reason as the setup timeout in ticket 08: one test ran past 5 s once with 13 files running in parallel.
- **Verified end to end** on the production build with `fake:echo` and the three live APIs, without keys: "Magnesium supplementation reduces sleep latency." got 10 candidates from all three providers (`openalex:5,europepmc:4,pubmed:1`). A French Claim failed with `invalid_output`, as it should with the stand-in: its only query is the French Claim itself, which fails the "at least one English query" check; a real model adds an English query. Not run against a real model.
