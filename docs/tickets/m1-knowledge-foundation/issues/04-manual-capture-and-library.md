# 04: Manual Capture and the Library

Status: ready-for-agent
Blocked by: 02

Spec: [M1 spec](../spec.md) stories 13, 16, 17, 34, 58; "Capture as a stored record"; [UX spec](../../../UX_SPEC.md) §3.3, §3.5, §3.6.

## What to build

A user types something they learned on the Capture screen, optionally with a Note, and taps Capture. The Capture record (their exact input) and one Discovery are saved together, and they land on the Discovery page, where their text appears under "You wrote". The Library lists their Discoveries, newest first.

## Acceptance criteria

- [x] Capturing text stores a Capture (verbatim text, optional Note, client-generated idempotency key, timestamps) and one Discovery in one transaction.
- [x] Sending the same idempotency key again returns the existing Discovery and creates nothing new.
- [x] The Capture is never modified by any later operation.
- [x] The Discovery page shows the Capture text under "You wrote" and the Note.
- [x] The Library lists Discoveries newest first, 30 at a time, with the empty state from the UX spec.
- [x] The Capture screen detects a URL in the box; until ticket 15 lands, URL Captures are refused with a clear message.
- [x] Tests: capture, idempotent replay, and that user B cannot read or list user A's Discoveries.

## Comments

**2026-12-04, implementation notes**

- **A manual Discovery shows its Capture's text** rather than storing a copy: the user's words exist once, in the Capture, which is never updated. `discoveries.ai_text` holds AI-written text for Discoveries extracted from a Source (ticket 15).
- **The Note typed at capture is stored twice:** verbatim on the Capture (never changed) and as the Discovery's first Note, so ticket 05 only adds editing and deleting Notes. The `notes` table is created here.
- **Ownership is enforced by the database too:** Discoveries reference their Capture, and Notes their Discovery, together with `user_id`, so no row can point at another user's record.
- **Idempotency key:** the server issues one per Capture form; the offline queue (ticket 19) will generate its own. A replay, including two simultaneous ones, returns the first Discovery.
- **Every page load and action calls `requireUser`**: a page's server load runs alongside its layout's, so the `(app)` layout's redirect alone does not protect page data.
- **Verified end to end** on the production build with curl: empty state, capture with Note, "Captured." confirmation, replay of the same key, URL and empty input refused, another user gets 404 on the Discovery and an empty Library, signed-out reads and posts redirect to sign-in, UTF-8 text round-trips unchanged. Not verified in a real browser.
