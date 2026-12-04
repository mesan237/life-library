# 19: Offline capture and PWA install

Status: ready-for-agent
Blocked by: 15

Spec: [M1 spec](../spec.md) stories 30–36; "Offline capture and PWA"; P14; [UX spec](../../../UX_SPEC.md) §2, §3.3–3.4.

## What to build

The app can be installed to the home screen. Without a connection, a user can still capture text or a URL: it is stored on the device and sent automatically when they are back online or next open the app. They can see what is still waiting, and a capture sent twice never appears twice.

## Acceptance criteria

- [ ] A web app manifest and a service worker that caches the app shell; the app is installable on Android and iOS.
- [ ] Offline, Capture stores the input with its idempotency key in an IndexedDB queue and shows "Saved on this device…".
- [ ] Queued captures are sent on the `online` event, on app open, and through Background Sync where supported.
- [ ] The offline banner and the "N captures waiting" banner appear as in UX spec §2; the queue screen lists, sends and deletes queued captures, and shows "Couldn't send. Sign in to send" for an expired session.
- [ ] Replays never create duplicates (server idempotency from ticket 04).
- [ ] The bundle budget still passes.
- [ ] A Playwright test captures offline, goes online, and finds exactly one Discovery.
