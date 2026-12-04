# 20: Android share target

Status: ready-for-agent
Blocked by: 19

Spec: [M1 spec](../spec.md) story 29; P13; [UX spec](../../../UX_SPEC.md) §3.3.

## What to build

An Android user who installed the app can share a link or text from any app straight into Life Library: the Capture screen opens pre-filled, ready to capture in one tap or add a Note first.

## Acceptance criteria

- [ ] The manifest declares a share target for URLs and text.
- [ ] Shared content opens Capture pre-filled with the keyboard closed; a shared URL inside text is recognised as a URL Capture.
- [ ] Sharing while offline queues the capture as in ticket 19.
- [ ] Confirms the share target works with SvelteKit's service worker; the outcome is noted in Comments.
- [ ] A Playwright test on an Android-emulated browser covers a shared URL.
