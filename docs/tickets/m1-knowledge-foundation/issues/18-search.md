# 18: Search

Status: ready-for-agent
Blocked by: 06, 07, 12

Spec: [M1 spec](../spec.md) stories 68–71; "Search"; P25; [UX spec](../../../UX_SPEC.md) §3.9.

## What to build

A user searches their library by keyword in French or English, accents ignored, across Capture text, Claims, Summaries, Notes, Tags and Source names, and narrows results with filters for Category, Tag, Source, Verdict and review status.

## Acceptance criteria

- [x] Each Discovery has a search document built in its language's dictionary with `unaccent`, kept up to date when any part changes.
- [x] Queries match under both English and French dictionaries with accents removed ("evenement" finds "événement"; "dormir" finds "dort").
- [x] Filters combine with keywords and each other; the Verdict filter uses the latest Evaluation of any Claim.
- [x] Filters show as removable chips; matching words are highlighted; the empty state matches the UX spec.
- [x] Results are limited to the acting user, always.
- [x] Tests: stemming in both languages, accents, combined filters, isolation.

## Comments

**2026-12-04, from ticket 01:** Postgres's French stemmer (Snowball) handles regular endings but not irregular verbs: "dorment" stays "dorment", so "dormir" will not find "dort". Use regular forms for the stemming test (for example "enfants" finds "enfant"), and treat irregular forms as out of scope for M1 keyword search.

**2026-12-10, implementation notes**

- **Search document:** `discoveries.search_document` (a `tsvector`, GIN-indexed). Its text is weighted A (Capture or AI-written text), B (Claims and Summary) and C (Notes, Tags and Source name). It is built in the Discovery's language with two new configurations, `life_en` and `life_fr`, which apply `unaccent` before the stemmer. A Discovery with no detected language uses the user's preferred language.
- **Kept up to date by triggers** (migration 0012), all calling `refresh_search_document(id)`: on Discoveries (insert, or a change to the AI text, Summary, language or Source), on Claims, Notes and Tag links (insert, update, delete), on a Source rename, and on a change of preferred language (for Discoveries with no detected language). No application code can forget to refresh it. Existing Discoveries are back-filled by the migration.
- **Matching:** keywords go through `websearch_to_tsquery` under both `life_en` and `life_fr`, joined with OR, so a query matches whichever language's stem fits, accents removed. Any input is accepted (quotes, operators, symbols). Results are ranked with `ts_rank`; without keywords, the filters alone apply, newest first. Pages of 30.
- **Filters** combine with keywords and with each other: Category, Tag (normalised like the user's own), Source, review status, and Verdict. For the Verdict, Evaluation's `claimIdsWithVerdict` returns the Claims whose latest *completed* Evaluation has that Verdict, and Library maps them to Discoveries, so neither module reads the other's tables. Every condition includes the acting user.
- **Highlighting:** `ts_headline` with private control characters as markers. The server splits the text into segments and the page renders matched ones in `<mark>`, without ever inserting HTML, so text containing markup stays text.
- **Page:** a GET form (results can be bookmarked; it works without JavaScript) with the search box and the five filters, filters in use as removable chips, results in the Library row style, paging, and "No Discoveries match. Try fewer words or remove a filter."
- **Out of scope** (ticket 01): irregular French verbs ("dormir" will not find "dort"). Also, English stop words are dropped from queries, so "why we sleep" searches only for "sleep".
- **Tests:** accents both ways; French stemming ("enfant" finds "enfants"); English stemming ("runs" finds "running"); matching under both dictionaries; every searched part; the document following edits, deletions, a Tag removed and a Source rename; highlighting; odd query input; every filter alone and combined; the latest-Verdict filter (earlier Verdicts ignored); paging; isolation (another user's ids in filters return nothing).
- **Verified end to end** on the production build: "evenement" and "événement" (sent in UTF-8 from a file) both found "Un **événement** important…"; "enfant" highlighted "enfants"; "runs" highlighted "Running", with the Discovery's `<b>` and `<script>` shown as text; the Tag filter and its chip; the empty message; and another user finding nothing for the same words. Not checked in a real browser.
