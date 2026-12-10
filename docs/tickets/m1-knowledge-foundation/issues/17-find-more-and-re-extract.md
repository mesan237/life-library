# 17: Find more and re-extract

Status: ready-for-agent
Blocked by: 15

Spec: [M1 spec](../spec.md) stories 25, 27; P18, P19; [UX spec](../../../UX_SPEC.md) §3.8.

## What to build

On a Source, a user can choose "Find more" to get further Discoveries the first run left out, or "Re-extract" to process the Source again deliberately. Both use quota and keep existing Discoveries.

## Acceptance criteria

- [x] "Find more" is available once an extraction run completed; it sends the existing Discoveries so the model skips them, and drops exact repeats.
- [x] "Re-extract" asks for confirmation that it uses quota and keeps existing Discoveries, then fetches the content again and runs a new extraction.
- [x] Each run is recorded with its own status; the Source shows the latest.
- [x] Tests cover both actions and that existing Discoveries are never removed.

## Comments

**2026-12-10, implementation notes**

- **`requestExtraction(source, "find_more" | "re_extract")`** (Processing) adds an extraction run on the Source's latest URL Capture (for a video, the latest one with a transcript) and queues it. Refused with `in_progress` while any run of the Source is waiting or running, `ai_off` when AI is off, `not_found` for a Source with no URL Capture (one named by hand) or another user's Source, and, for "find more" only, `nothing_extracted_yet` until some run has completed. Re-extract is allowed after a failed or skipped run, so it is also how an unreadable page is tried again on purpose. Both use quota through the gateway like any run.
- **Find more** sends the existing Discoveries' text in an `<existing>` block so the model skips them, and drops any word-for-word repeat it returns anyway (AI spec §3.1).
- **Re-extract** fetches the content again and runs a fresh extraction (the model is not told what exists). It also drops word-for-word repeats of existing Discoveries, so re-reading an unchanged page does not duplicate everything. AI spec §3.1 names this rule only for "find more"; the user confirmed it for re-extract on 2026-12-10.
- **Existing Discoveries are never removed** by either action, whether the new run adds some, finds none, fails or is skipped.
- **Each run is its own row** with its own status, kind and count (ticket 15's `extraction_runs`); the Source shows the latest, named after its action ("Find more: 2 new Discoveries found.", "Re-extract: No new Discoveries found.").
- **Source page:** "Find more" (once any run completed) and "Re-extract…", which first asks "Re-extract this Source? It reads the page (or transcript) again and uses part of your monthly AI budget. The Discoveries you already have are kept." Both are hidden while a run is active; refusals show as a message.
- **Tests:** find more (existing sent, repeat dropped, all kept), re-extract (fetched again, repeat dropped, old kept), Discoveries kept after a failed re-extract, refusals (in progress, nothing completed yet, AI off, a Source named by hand), and isolation.
- **Verified end to end** on the production build with `fake:echo` against a real Wikipedia page: 3 Discoveries from the first run; "Find more" and "Re-extract" each read the page again and reported "No new Discoveries found" (the stand-in returns the same paragraphs, all dropped as repeats), leaving 3; the confirmation text; and a second request during a run refused with "This Source is already being read."
