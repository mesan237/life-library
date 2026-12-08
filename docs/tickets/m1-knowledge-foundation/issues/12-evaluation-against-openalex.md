# 12: Evaluation against OpenAlex

Status: ready-for-agent
Blocked by: 09

Spec: [M1 spec](../spec.md) stories 47–52; "Evaluation procedure"; [ADR 0001](../../../adr/0001-evaluations-cite-only-retrieved-evidence.md); [AI spec](../../../AI_SPEC.md) §3.5, §3.6; [UX spec](../../../UX_SPEC.md) §3.7, §5.1.

## What to build

Every Claim is evaluated automatically. The user opens a Claim and sees its Verdict with its one-line meaning, a plain-language explanation, and the Evidence it relied on (title, authors, year, venue, excerpt, link). A *Mixed* Verdict shows the supporting and contradicting Evidence separately. When no research is found the Verdict is *Insufficient evidence*, and nothing is ever invented.

## Acceptance criteria

- [x] An Evidence search port exists with a scripted fake and an OpenAlex adapter returning candidates (stable id, title, authors, year, venue, abstract, link, provider).
- [x] One Evaluation runs per Claim, in parallel, after Claims exist: up to 3 queries, at most 10 unique candidates.
- [x] No candidates: *Insufficient evidence* with an explanation and no assessment call.
- [x] Candidates are sent with local ids; every check in AI spec §3.6 is enforced, including the dose check. Any failure records the Evaluation as failed with `invalid_output` and no Verdict.
- [x] Each relied-on candidate is stored as Evidence with provider data, retrieval time and a short excerpt, and which side it supports for *Mixed*.
- [x] The Claim screen and the Claim list on the Discovery page show the latest Verdict with icon and meaning; Evidence opens the provider page in a new tab.
- [x] With AI off, nothing is sent to the evidence APIs either.
- [x] Tests: empty evidence, invented id, *Mixed* with both sides, *Mixed* with one side empty, invented dose, schema failure.

## Comments

**2026-12-07, implementation notes**

- **Evaluation module** (`src/lib/server/evaluation/`): `evaluations` (append-only, each with its own status, reason, retries and next attempt, like a step; a database check ties "completed" to having a Verdict and an explanation) and `evidence` (provider, provider id, title, authors, year, venue, link, a 300-character excerpt, the side for *Mixed*, and when it was retrieved).
- **When Evaluations run:** completing the Claims step creates one pending Evaluation per Claim in the same transaction, and queues them after the commit. They run in parallel on the same queue as steps. Migration 0009 gives existing Claims a pending Evaluation. The retry delays, the transient and skipping reasons, and global-cap pausing now live in `processing/lifecycle.ts`, shared by steps and Evaluations; `evidence_search_error` is transient.
- **Procedure:** `write_queries` (1 to 3 queries, de-duplicated; at least one must look English, meaning no accents and no common French words, otherwise `invalid_output`), then search (at most 10 unique candidates), then either *Insufficient evidence* with a fixed explanation in the user's language and no model call, or `assess_claim`. Candidates are sent as `c1…c10` with excerpts of at most 1,500 characters. Every §3.6 check runs in the gateway (`assessmentIsValid`): ids sent, at least one relied on for a real Verdict, both sides for *Mixed*, no overlap and both sides within relied-on, and every dose in the explanation present in the Claim or a relied-on excerpt. Any failure records the Evaluation as failed, with no Verdict and no Evidence.
- **AI off:** checked before anything is sent, so neither the AI provider nor OpenAlex receives anything. Quota and the global cap apply through the gateway's checks on both model calls.
- **OpenAlex adapter:** `filter=title_and_abstract.search:<query>,has_abstract:true`, with `select` limited to the fields used and an optional `OPENALEX_API_KEY` as `api_key`. Commas, colons and pipes are removed from queries because they would break the filter syntax. Results are merged round-robin across the queries, de-duplicated by work id, and works without an abstract are skipped. The abstract is rebuilt from the inverted index. Links are kept only if they are `http(s)`, falling back to the DOI or the OpenAlex id. A generic User-Agent is sent, with no user details. One query failing is not an error; all failing is `evidence_search_error`.
- **Checked against OpenAlex's docs and live API (2026-12-07):** a key is optional, sent as `api_key` or as a Bearer header. Without one, calls share USD 0.10/day per IP; a free key gives USD 1/day. A search costs USD 0.001 per call, ten times the list price the research quoted; corrected in `docs/research/ai-and-evidence-apis.md`. So without a key, about 33 Claims a day can be evaluated (3 queries each), and about 330 with a free key. `title_and_abstract.search` returned 39 focused results where the full-text `search=` returned 5,842. OpenAlex's response invites agents to request a key with the user's email; that was not done.
- **UI:** the Claim screen shows the Verdict (icon and label), its one-line meaning, the explanation in an AI panel, "Based on N studies found automatically on [date]. Open them to check for yourself." ("Searched automatically on [date]." when nothing was found), and the Evidence: title linking to the provider page in a new tab, the first three authors then "et al.", year, venue and excerpt. A *Mixed* Verdict is split under "Supports the claim" and "Contradicts the claim". A waiting, failed or skipped Evaluation shows its status, reason and Retry. The Discovery page shows each Claim's Verdict and meaning, and the Processing list has an "Evaluations" line (with Retry) derived from the latest Evaluation of each Claim.
- **Development stand-in:** `fake:echo` turns the Claim into one query (real OpenAlex results) and relies on the first candidate with an explanation that says it is a stand-in and means nothing.
- **Tests:** a valid run with local ids and stored Evidence; empty evidence with no assessment call; *Mixed* with both sides stored; invalid output for an invented id, *Mixed* with one side empty, overlapping sides, a side outside relied-on, a real Verdict relying on nothing, an invented dose, a schema failure (too short, unknown Verdict); a dose found in an excerpt accepted; a non-English query set; the 10-candidate budget; AI off sending nothing; search failure retried then failed, then retried by hand; isolation and deletion; the dose and English heuristics; and the OpenAlex adapter against a fake `fetch`.
- **Verified end to end** on the production build with `fake:echo` and **real OpenAlex, without a key**: "Magnesium supplementation reduces sleep latency." got 10 candidates, a stored Evidence item (a 2026 systematic review) with title, author, year, venue, excerpt and a link opening in a new tab, and "Some support" on the Discovery and Claim pages. A made-up claim gave *Insufficient evidence* with no assessment call. No content in the logs. Not run against a real model.
- **Not metered:** OpenAlex costs (USD 0.001 per search) are not in `ai_usage` or the quotas; they are covered by OpenAlex's own daily budget.
