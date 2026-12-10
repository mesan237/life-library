# 15: URL Capture for web articles

Status: ready-for-agent
Blocked by: 07, 09

Spec: [M1 spec](../spec.md) stories 18, 22–24, 26, 28; "Capture as a stored record"; P3, P18, P19; [AI spec](../../../AI_SPEC.md) §3.1; [UX spec](../../../UX_SPEC.md) §3.3, §3.8, §4.

## What to build

A user pastes an article URL and taps Capture. They land on the new Source, which shows the extraction run in progress, then up to 10 Discoveries, each processed like a manual one. Capturing the same article again, even with tracking parameters, takes them to the existing Source without using quota. A URL the app cannot read is still saved as a Source with the reason shown, and the user can add a Discovery by hand.

## Acceptance criteria

- [x] URLs are normalised (lower-case host, tracking parameters such as `utm_*`, `fbclid`, `gclid` removed, fragment dropped); a normalised URL is unique per user.
- [x] A duplicate goes to the existing Source with "You captured this on [date]" and runs nothing.
- [x] A new URL creates the Source and the Capture in one transaction and queues an extraction run.
- [x] Content fetcher port with a fake and a production adapter for HTML (Mozilla Readability). It refuses private, loopback and link-local addresses, re-checks every redirect, follows only a few, and enforces size and time limits. It returns typed reasons.
- [x] The extraction run applies AI spec §3.1 (60,000-token cap recorded as truncated, at most 10 Discoveries, Claims with Risk levels). Each Discovery's Claims step completes immediately and its other steps run.
- [x] URL Discoveries show their AI-written text under "AI, from [Source]".
- [x] An unreadable URL ends the run *skipped* with its reason; the Source shows the UX spec message and "Add a Discovery by hand".
- [x] Tests: tracking-parameter duplicates, fetcher refusals (private address, redirect to one, too large, timeout), zero Discoveries, the 10 cap, truncation.

## Comments

**2026-12-09, implementation notes**

- **URL normalisation** (`normalizeUrl`): http(s) only, lower-case host, default port, fragment and credentials dropped, tracking parameters removed (`utm_*`, `fbclid`, `gclid`, `msclkid`, `mc_cid`, `igshid`, YouTube's `si` and similar), and the remaining parameters sorted. `sources.normalized_url` is unique per user (partial unique index). Only Sources created by a URL Capture have one; a URL Source typed by hand (ticket 07) does not take part in duplicate detection (confirmed by the user on 2026-12-10).
- **Capture** (`captureUrl`): the URL and Note are stored verbatim as a Capture in every case, even a duplicate, so nothing the user typed is lost. A duplicate points the Capture at the existing Source and starts nothing; the user lands there with "You captured this on [date]". A new URL creates the Source (named after the address until the page title is known, and the title never overwrites a name the user changed), links the Capture, and creates the extraction run in the same transaction through Library's `onUrlCaptured` hook. Two captures of the same URL at the same moment fall back to the duplicate path on the unique index.
- **Content fetcher** (`src/lib/server/fetcher/`, port plus fake):
  - only http(s) on the default ports, with no credentials;
  - addresses are checked **at connection time**, in the HTTP agent's DNS lookup, so every redirect and any DNS rebinding are covered, and a name is refused if *any* of its addresses is not public;
  - literal IPs are checked before the request;
  - blocked: private, loopback, link-local (including cloud metadata), CGNAT, documentation, multicast and reserved IPv4; IPv6 loopback, unique-local, link-local, multicast, NAT64, 6to4 and Teredo; and IPv4 embedded in IPv6;
  - at most 5 redirects, 5 MB (declared or streamed), and a 15 s deadline for the whole fetch;
  - HTML only (PDF and YouTube are ticket 16), decoded with its declared charset, then read with Mozilla Readability on linkedom. Only text is used, never HTML, so no sanitiser is needed.
  - Reasons: 404/410 → `content_not_found`; 401/402/403/451 → `content_blocked`; 429/5xx, network errors and the deadline → `content_timeout` (transient, retried); other types, refused addresses, too many redirects → `content_unsupported`; over 5 MB → `content_too_large`; under 200 characters of text → `content_no_text`.
  - Uses `undici`'s own fetch and Agent (new dependency), which needs Node ≥ 22.19, so `engines` is raised.
- **Extraction run** (`extraction_runs`, same lifecycle as steps; content reasons skip, `content_timeout` retries): AI off skips it without fetching; the fetched title names the Source; content over 60,000 tokens (4 characters each) is cut at a paragraph boundary and the run records `truncated`. `extract_discoveries` (AI spec §3.1) then runs, and the Discoveries are saved in one transaction: AI-written text, Claims with Risk levels (uncertain raised), filed under Uncategorized. Each Discovery's Claims step is created completed, its other steps pending, and each Claim gets a pending Evaluation; all are queued after the commit. Discoveries are timestamped a millisecond apart so newest-first lists keep extraction order.
- **More than 10 Discoveries is not a failure:** the first 10 are kept, because the model lists them most significant first (story 26). AI spec §3.1 lists the cap among its checks, which could be read as failing the run; failing would throw away good work and spend quota again. Confirmed by the user on 2026-12-10. Output with more than 30 is still rejected as invalid.
- **Retry:** a failed or skipped run can be retried from the Source page (`retryExtraction`), per UX spec §4; for an unreadable page, "You can still add what you learned by hand" links to Capture with the Source pre-filled.
- **UI:** a link pasted into Capture goes to its Source page, which shows the run's status (refreshed every 5 s while it runs), the number of Discoveries found or "No Discoveries found", "only its first part was read" when truncated, the reason and actions when it could not be read, and "You captured this on [date]" for a duplicate. URL Discoveries show "AI, from [Source]" with a link to it.
- **Tests:** normalisation; tracking-parameter duplicates running nothing; replay; invalid URL; extraction with Claims, Source naming, steps and Evaluations queued; zero Discoveries; the 10 cap; truncation; unreadable page skipped with the Source kept; timeout retried then failed; schema failure saving nothing; AI off fetching nothing; Retry; isolation. Fetcher (against a local server with an injected resolver): reading an article and its charset, a redirect, refusals (private, loopback, IPv6 and mapped loopback, metadata, names resolving privately, mixed answers, other schemes, ports, credentials), redirects to a private address or name, the redirect limit, size limits declared and streamed, the deadline, status mappings, unknown hosts, and the address policy table.
- **Verified end to end** on the production build with `fake:echo` and the real internet: a Wikipedia article with `utm_source` became the Source "Sleep hygiene" with 3 stand-in Discoveries shown under "AI, from Sleep hygiene"; the same URL in upper case with a `#fragment` went to that Source with "You captured this on…"; a missing Wikipedia page showed "This page doesn't exist any more." with "add by hand"; `http://169.254.169.254/latest/meta-data/` was refused ("We can't read this kind of link yet."). No URL or content in the logs. Not run against a real model.
