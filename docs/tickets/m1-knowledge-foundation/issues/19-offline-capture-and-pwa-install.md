# 19: Offline capture and PWA install

Status: ready-for-agent
Blocked by: 15

Spec: [M1 spec](../spec.md) stories 30–36; "Offline capture and PWA"; P14; [UX spec](../../../UX_SPEC.md) §2, §3.3–3.4.

## What to build

The app can be installed to the home screen. Without a connection, a user can still capture text or a URL: it is stored on the device and sent automatically when they are back online or next open the app. They can see what is still waiting, and a capture sent twice never appears twice.

## Acceptance criteria

- [x] A web app manifest and a service worker that caches the app shell; the app is installable on Android and iOS.
- [x] Offline, Capture stores the input with its idempotency key in an IndexedDB queue and shows "Saved on this device…".
- [x] Queued captures are sent on the `online` event, on app open, and through Background Sync where supported.
- [x] The offline banner and the "N captures waiting" banner appear as in UX spec §2; the queue screen lists, sends and deletes queued captures, and shows "Couldn't send. Sign in to send" for an expired session.
- [x] Replays never create duplicates (server idempotency from ticket 04).
- [x] The bundle budget still passes.
- [x] A Playwright test captures offline, goes online, and finds exactly one Discovery.

## Comments

**2026-12-11, setup decisions confirmed by the user** (all six as recommended): SvelteKit's own service worker (no Workbox); a hand-written IndexedDB helper; a JSON endpoint `POST /api/captures`; network-first pages with the Capture and queue pages kept for offline use; Playwright (Chromium only) in CI against the production build; generated placeholder icons.

**2026-12-11, implementation notes**

- **One capture path.** `src/lib/server/capture-submission.ts` (`submitCapture`) holds what the Capture form's action did, so the form and `POST /api/captures` behave the same. Replays are idempotent through the ticket 04 key. The endpoint answers 200 `{ok, location}`, 400 `{message}` (refused for good), 401 `signed_out`, and 409 `other_user`.
- **Queue on the device:** `src/lib/capture-queue.ts`, used by both the pages and the service worker. Each record is keyed by its idempotency key and stores the account that captured it. States: waiting, signed_out (retried after sign-in) and rejected (shown with the server's message; the user deletes it). A send claims each record inside an IndexedDB transaction, and a claim older than 60 s is treated as abandoned. This stops a page and the service worker sending the same capture at the same moment (and if they did, the key would still prevent a duplicate). Changes are announced over a `BroadcastChannel`.
- **When captures are sent:** when an (app) page opens (`ConnectionBanner`), on the `online` event, through Background Sync (tag `send-captures`, registered whenever one is queued; Chrome and Android only), and with "Send now" on the queue screen.
- **Two ways to queue offline.** (1) The Capture page checks `navigator.onLine` before submitting and, offline, stores the capture itself: it stays on Capture, clears the box and shows "Saved on this device…". (2) When the device reports a connection but the request fails, or JavaScript hasn't loaded, the service worker catches the failed form POST, stores it and redirects to `/capture?saved`.
- **Idempotency key:** with JavaScript, the Capture page makes a new key each time it is shown. A cached copy of the page would otherwise reuse the server's key, and two offline captures would be stored as one.
- **Service worker** (`src/service-worker/`, with its own tsconfig as SvelteKit 3 requires): it precaches the built files and `static/` (cache-first). Page loads are network-first, and only `/capture` and `/capture/queue` are kept. Other pages offline show `static/offline.html` ("You're offline"). The kept pages are fetched again when a new version activates, and filled in when an (app) page asks (`warm-pages`). They hold the user's Source names, so they are dropped on sign-out (message from Settings) and whenever a kept page redirects (signed out). Offline, in-app links do a full load (`beforeNavigate`), so the service worker can answer them.
- **Install:** `static/manifest.webmanifest` (standalone, start URL `/library`), a theme colour, and an apple-touch-icon. The icons are placeholders made by `npm run icons` (`scripts/generate-icons.mjs`).
- **Banners** (UX §2) sit at the top of every (app) page in a polite live region: "You're offline…" and "N captures waiting to be sent" (a link to the queue, hidden on the queue screen itself).
- **Bundle:** heaviest first load 46.0 KB of 200 KB; the service worker is 2.85 KB gzip and is not part of the first load.
- **Tests:** `capture-submission.test.ts` covers three sends stored once with processing queued once, a URL replayed once with one extraction, a typed Source, rejections with the form's wording, and two users with the same key. Playwright (`e2e/`, `npm run build` then `npm run test:e2e`) covers an offline capture (a fresh offline load of Capture, the toast, the banner, the queue screen offline, back online, exactly one Discovery), a failed send while the device seems online (the service worker keeps it, then it is sent once), a replay through the endpoint stored once, and the endpoint's 401.
- **Not verified:** installing on a real iPhone and Android phone, which can't be automated (the user is to try it). Background Sync was not exercised directly; the `online` event and app-open paths were.
- **Known limit:** captures queued under one account and then found under another account on the same device are refused (409) and shown as "Couldn't send. Sign in to send" until the first account signs in again.
