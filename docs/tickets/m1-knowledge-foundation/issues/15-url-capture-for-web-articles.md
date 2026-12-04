# 15: URL Capture for web articles

Status: ready-for-agent
Blocked by: 07, 09

Spec: [M1 spec](../spec.md) stories 18, 22–24, 26, 28; "Capture as a stored record"; P3, P18, P19; [AI spec](../../../AI_SPEC.md) §3.1; [UX spec](../../../UX_SPEC.md) §3.3, §3.8, §4.

## What to build

A user pastes an article URL and taps Capture. They land on the new Source, which shows the extraction run in progress, then up to 10 Discoveries, each processed like a manual one. Capturing the same article again, even with tracking parameters, takes them to the existing Source without using quota. A URL the app cannot read is still saved as a Source with the reason shown, and the user can add a Discovery by hand.

## Acceptance criteria

- [ ] URLs are normalised (lower-case host, tracking parameters such as `utm_*`, `fbclid`, `gclid` removed, fragment dropped); a normalised URL is unique per user.
- [ ] A duplicate goes to the existing Source with "You captured this on [date]" and runs nothing.
- [ ] A new URL creates the Source and the Capture in one transaction and queues an extraction run.
- [ ] Content fetcher port with a fake and a production adapter for HTML (Mozilla Readability). It refuses private, loopback and link-local addresses, re-checks every redirect, follows only a few, and enforces size and time limits. It returns typed reasons.
- [ ] The extraction run applies AI spec §3.1 (60,000-token cap recorded as truncated, at most 10 Discoveries, Claims with Risk levels). Each Discovery's Claims step completes immediately and its other steps run.
- [ ] URL Discoveries show their AI-written text under "AI, from [Source]".
- [ ] An unreadable URL ends the run *skipped* with its reason; the Source shows the UX spec message and "Add a Discovery by hand".
- [ ] Tests: tracking-parameter duplicates, fetcher refusals (private address, redirect to one, too large, timeout), zero Discoveries, the 10 cap, truncation.
