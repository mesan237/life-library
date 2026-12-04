# 04: Manual Capture and the Library

Status: ready-for-agent
Blocked by: 02

Spec: [M1 spec](../spec.md) stories 13, 16, 17, 34, 58; "Capture as a stored record"; [UX spec](../../../UX_SPEC.md) §3.3, §3.5, §3.6.

## What to build

A user types something they learned on the Capture screen, optionally with a Note, and taps Capture. The Capture record (their exact input) and one Discovery are saved together, and they land on the Discovery page, where their text appears under "You wrote". The Library lists their Discoveries, newest first.

## Acceptance criteria

- [ ] Capturing text stores a Capture (verbatim text, optional Note, client-generated idempotency key, timestamps) and one Discovery in one transaction.
- [ ] Sending the same idempotency key again returns the existing Discovery and creates nothing new.
- [ ] The Capture is never modified by any later operation.
- [ ] The Discovery page shows the Capture text under "You wrote" and the Note.
- [ ] The Library lists Discoveries newest first, 30 at a time, with the empty state from the UX spec.
- [ ] The Capture screen detects a URL in the box; until ticket 15 lands, URL Captures are refused with a clear message.
- [ ] Tests: capture, idempotent replay, and that user B cannot read or list user A's Discoveries.
