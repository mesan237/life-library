# Research: Frontend, PWA capabilities and content extraction for Life Library

Researched 2026-12-04. Every source in the "Sources" section was accessed on 2026-12-04. Citations look like [S12]. Anything not confirmed in a primary source or a local measurement is marked **UNVERIFIED**.

---

## Summary and recommendation

**Recommendation (not a decision; see the ADR process):**

1. **Frontend: Svelte 5.** Use **SvelteKit** if the backend is TypeScript/Node or Supabase. Use **Inertia 3 + Svelte** if the backend is Laravel. Both fit the ~200 KB budget easily: a SvelteKit hello-world measured **~33 KB gzip** of client JS, and Inertia+Svelte measured **~47 KB gzip**. SvelteKit registers a service worker for you [S20]. Laravel ships an official Svelte + Inertia starter kit [S25]. If the backend is chosen later, the components carry over between the two. Preact + Vite (~6 KB) is the leanest SPA option, and Blade + htmx (~17 KB) is the leanest Laravel option.
2. **React/Next.js is a poor fit.** A minimal Next.js 16.5 App Router page measured **~172 KB gzip** of JS before any app code. Adding the full `supabase-js` client (~57 KB gzip measured) would exceed the budget.
3. **Offline capture: build it as a small standalone module that works the same on every frontend.** Queue captures in IndexedDB and replay them on app open and on the `online` event. Use Background Sync only as an extra on Android, because Safari/iOS does not support it [S2]. On Android, receive shares with Web Share Target via POST, which Chrome supports from version 76 [S1][S6]. On iOS there is no share target [S1], so use a paste field. `navigator.clipboard.readText()` works on iOS 13.1+ [S11].
4. **Extraction runs on the server.**
   - Articles: Mozilla Readability with linkedom/jsdom (Node), or fivefilters/readability.php v4 (PHP 8.4+), plus DOMPurify-style sanitising.
   - PDFs: `unpdf` (Node) or poppler `pdftotext` via `spatie/pdf-to-text` (PHP).
   - Scanned PDFs: detect "no text layer" and flag them. Optional OCR with OCRmyPDF/Tesseract (eng+fra).
   - JS-heavy or blocked pages: optionally fall back to a paid reader (Jina Reader, Firecrawl).
5. **YouTube captions are a product and legal risk.**
   - The official `captions.download` endpoint requires permission to edit the video's captions [S30], so it cannot fetch captions for other people's videos.
   - Unofficial transcript libraries use undocumented InnerTube endpoints. YouTube's API Developer Policies forbid scraping and the use of undocumented APIs [S32], and YouTube's Terms forbid automated access [S31].
   - These libraries also break and are blocked on cloud hosts (see the open issues in [S34][S36]).
   - Recommendation: ship YouTube as "link + metadata (Data API `videos.list`, 1 unit) + optional user-pasted transcript". Treat automated transcript scraping as out of scope unless a legal review accepts the risk.

---

## A. Frontend options

### A.1 Measured baseline JS (hello-world counter, production build)

**Method:** I built minimal apps locally on 2026-12-04 with the npm `latest` versions available that day. Each app renders one interactive counter. "gzip" is `gzip -9`. "brotli" is Node zlib Brotli (default quality). These are **floor** numbers: real apps add routing, forms, state and an API client. Scratch builds are not committed.

| Option | Versions measured | Client JS gzip | Client JS brotli | Notes |
|---|---|---|---|---|
| Preact + Vite SPA | preact 11.2.0, vite 8.4.1 | **5.9 KB** | 5.3 KB | Preact advertises itself as a "3kB alternative to React" [S16]. Hooks and JSX runtime add to that. |
| SolidJS + Vite SPA | solid-js 2.0.4 | **4.5 KB** | 4.1 KB | No router. |
| SolidStart (bare template) | @solidjs/start 2.2.4 (on solid-js 1.9.x), nitro 3 beta | **5.4 KB** | – | Official `solid-start-v2/bare` template [S19], no router. The template declares Node ≥24 and its Nitro dependency is a beta. |
| Astro + 1 Preact island | astro 7.4.14, @astrojs/preact | **10.6 KB** (island page); **0 KB** on a page with no island | 9.5 KB | Zero JS by default; islands opt in with `client:*` [S17]. |
| SvelteKit (adapter-static, SPA fallback) | @sveltejs/kit 3.4.1, svelte 5.60.2 | **~33 KB** (all client chunks, including the error page) | 30.4 KB | Kit 3 no longer reads `svelte.config.js`; config goes in the Vite plugin [S21]. |
| Vue 3 + Vite SPA (reference) | vue 3.5.47 | 25.2 KB | 22.6 KB | Used by Inertia-Vue. |
| Inertia 3 + Svelte 5 (client side) | @inertiajs/svelte 3.11.0 | **47.5 KB** | 42.1 KB | Server side is Laravel. |
| Blade + htmx | htmx.org 2.0.11 (`latest`) | **16.8 KB** | 15.3 KB | The htmx site says "~16k min.gz'd". htmx 4.0 is out but not yet tagged `latest` on npm [S22][S23]. |
| Blade + Alpine.js only | alpinejs 3.17.6 | 19.9 KB | 18.0 KB | |
| Blade + **Livewire 4** | livewire v4.4.11 `dist/livewire.min.js` | **86.2 KB** | 75.4 KB | Livewire bundles Alpine and auto-injects its assets [S24]. |
| React 19 + Vite SPA | react/react-dom 19.3.1 | 68.5 KB | 58.3 KB | |
| **Next.js 16.5 App Router** (1 server page + 1 client component) | next 16.5.0 (Turbopack) | **~172 KB** (7 chunks referenced by the page) | 151 KB | Leaves ~28 KB of the ~200 KB budget. |
| Supabase client (add-on, any frontend) | @supabase/supabase-js 2.120.0 (auth + PostgREST calls) | 57.1 KB | 47.9 KB | Matters if the Supabase backend is chosen. Calling plain REST through a thin wrapper may be cheaper (**UNVERIFIED**, not measured). |

**Can React/Next.js meet ~200 KB?**
- Plain React + Vite (68.5 KB) can, with care.
- Next.js App Router starts at ~172 KB gzip in this measurement. Any real app code, an auth or Supabase client, and a service-worker helper would push it past ~200 KB. **Conclusion: Next.js is not a realistic fit for this budget.**
- The Next.js docs point to Serwist for service-worker offline caching and offer an experimental `useOffline` hook [S18].

### A.2 Qualitative comparison

| Option | Offline / PWA support | Dev complexity | Ecosystem | Fit: Laravel | Fit: Node/TS | Fit: Supabase |
|---|---|---|---|---|---|---|
| **SvelteKit** | Built in. `src/service-worker` is bundled and auto-registered, and `$app/manifest` lists build/static/prerendered files for precache [S20]. `vite-plugin-pwa` has a SvelteKit integration [S26]. | Low–medium. Server routes, form actions and SSR in one framework. | Large, active. | Possible (SPA via adapter-static, calling a Laravel API), but Laravel's native path is Inertia. | **Excellent**: one TS codebase, adapter-node. | **Excellent**: adapter-static or edge, supabase-js. |
| **Astro + Preact islands** | No built-in service worker; use `vite-plugin-pwa`'s Astro integration [S26]. | Low for content pages. An app-like, highly interactive UI means many islands sharing state [S17]. | Large. | Fine as a separate front end on an API. | Good (Astro server endpoints). | Good. |
| **Preact + Vite SPA** | Manual or `vite-plugin-pwa` (Workbox-based; lists Preact) [S26]. | Low, but you assemble router, forms and data fetching yourself. | Can use React components through `preact/compat` [S16]. | Good (static SPA served by Laravel or as an API client). | Good. | Good. |
| **SolidStart** | Not built in; `vite-plugin-pwa` lists SolidJS [S26]. | Medium. v2 template depends on a Nitro 3 **beta** and declares Node ≥24 [S19]; Solid 2.0 is on npm while SolidStart 2 still requires solid-js ^1.9 (from npm metadata). | Smallest of the set. | Weak. | Good. | Good. |
| **Blade + htmx** | No framework PWA support. You hand-write the service worker and IndexedDB queue (needed anyway for capture). Pages that need a server do not work offline. | Lowest for a PHP team. | htmx is dependency-free [S22]. | **Native**. | n/a | n/a |
| **Blade + Livewire 4** | `wire:offline` only shows or hides UI while offline; the docs do not describe queuing actions [S27]. Every interaction is a server round-trip. | Low for a PHP team. | Official Laravel starter kit (Livewire 4 + Flux) [S25]. | **Native**. | n/a | n/a |
| **Inertia 3 (Svelte/Vue/React)** | Not built in; `vite-plugin-pwa` lists Laravel [S26]. Inertia navigations are server round-trips, so offline capture must be a separate module (same as every option). | Medium. Laravel controllers + Svelte/Vue/React pages; page components are lazy-loaded per page by default [S29]. | Official adapters for React, Vue and Svelte [S29]. Official server adapters only for Laravel; Rails, Django and others are community-maintained [S28]. | **Native**: official Laravel starter kits for React, Svelte and Vue all use Inertia 3 [S25]. | Weak (no official Node adapter listed [S28]). | n/a |
| **React / Next.js** | Manifest support built in. Offline needs Serwist or similar; `useOffline` is experimental [S18]. | Medium–high. | Largest. | Possible (Inertia-React). | Native. | Good. |

---

## B. PWA platform capabilities (status on 2026-12-04)

| Capability | Android Chrome | iOS/iPadOS Safari (Home Screen web app) | Implication for Life Library |
|---|---|---|---|
| **Web Share Target** (`share_target` in the manifest) | Supported since Chrome Android 76 (desktop 89) [S1]. The app must be **installed** to appear in the share sheet [S6]. POST shares must be handled by a service-worker `fetch` handler; the docs recommend precaching the `action` page so it loads offline [S6]. | **Not supported** (BCD `safari_ios: false`) [S1]. MDN marks the feature experimental and not Baseline [S3]. No mention in the Safari 26.0–27 release notes [S8][S12][S13]. | Android: share → service worker stores the item in IndexedDB → replay later. iOS: paste field; `navigator.clipboard.readText()` is available on iOS 13.1+ [S11]. |
| **Background Sync** (`SyncManager`) | Supported since Chrome 49 [S2]. | **Not supported** [S2]. | Progressive enhancement only. Workbox's background-sync module stores failed requests in IndexedDB. Where Background Sync is missing it "will automatically attempt a replay whenever your service worker starts up" [S7]. Also replay from the page on app open and on `online`. |
| **Periodic Background Sync** | Chrome only, with conditions: app installed, engagement score, and the device has previously connected to the network [S9]. | Not documented as supported (**UNVERIFIED**). | Not needed. |
| **Web Push** | Supported. | iOS/iPadOS **16.4+**, **Home Screen web apps only**. Permission must be requested from a direct user interaction. Badging API also arrived in 16.4 [S4]. **Declarative Web Push** (no service worker needed for display) arrived in iOS/iPadOS 18.4 [S10]. | Optional for the MVP. If used, iOS users must install first. |
| **Storage persistence / eviction** | `navigator.storage.persist()` since Chrome 55 [S5]. | `persist()` listed from Safari iOS 15.2 in BCD [S5]. WebKit's policy post (Safari 17) says: Home Screen web apps get the same quotas as browser apps; default mode is best-effort; eviction can follow storage pressure or a period without interaction (ITP); `persist()` requests are granted by heuristics, such as whether the site is opened as a Home Screen web app [S14]. That post states no exact "7-day" figure. | Keep the offline queue small. Flush it as soon as the app is online. Call `persist()` after install. Never treat the device as the system of record. |
| **Install prompt** | `beforeinstallprompt` available (Chrome 61+) [S15]. Chrome requires HTTPS, a manifest with specific fields, an engagement heuristic, and an app that is not already installed [S16a]. New in 2026: an `<install>` HTML element origin trial (Chrome/Edge 148–153; the post does not say which platforms) and a separate `navigator.install()` origin trial [S38]. | No `beforeinstallprompt` [S15]. **iOS 26 change (2025):** every site added to the Home Screen opens as a web app by default; a manifest is no longer required ("zero requirements for installability") [S8]. | Android: custom install button. iOS: an instruction banner ("Share → Add to Home Screen"), as the Next.js guide also suggests [S18]. |

**2025–2026 changes found:**
- iOS 26 / Safari 26.0 (Sep 2025): default "Open as Web App" for Home Screen sites, and no manifest requirement [S8].
- Declarative Web Push from iOS 18.4 [S10].
- Safari 26.4 (Mar 2026) and 26.6 (Jul 2026): only IndexedDB and service-worker bug fixes [S12][S13].
- Safari 27.0 (released 2026-09-14) added the **Service Worker static routing API** and fixed several IndexedDB and service-worker bugs. It lists no Share Target, Background Sync, or Home Screen changes [S36a][S37].
- Chrome: Web Install API and `<install>` element in origin trials [S38].

---

## C. Content extraction

### C.1 Web articles

| Library | Language | Status (checked 2026-12-04) | Notes |
|---|---|---|---|
| **@mozilla/readability** | JS (browser/Node) | npm 0.6.0, Apache-2.0; repo pushed 2026-08 [S39] | Node needs a DOM such as jsdom. Keep jsdom's script execution disabled. Mozilla **strongly** recommends a sanitiser such as DOMPurify for untrusted input [S39]. `isProbablyReaderable()` gives a cheap pre-check. linkedom 0.18.15 is a lighter DOM (**UNVERIFIED** compatibility with Readability). |
| **defuddle** | JS | npm 0.19.13, MIT. The README says "very much a work in progress" [S40] | Readability alternative from Obsidian Web Clipper. More forgiving, outputs Markdown, extracts schema.org metadata [S40]. |
| **fivefilters/readability.php** | PHP | v4.1.0 (2026-07-30), Apache-2.0 [S41][S42] | v4 is a rewrite tracking Readability.js 0.6.0 method by method. Requires **PHP 8.4+** (native Lexbor HTML parser); tested against Mozilla's corpus [S41]. |
| andreskrey/readability.php | PHP | Last release v2.1.0 (2019). Packagist marks it **abandoned** in favour of fivefilters/readability.php [S42] | Do not use. |
| @postlight/parser | JS | Last pushed 2024-07 (GitHub API) | Stale; avoid. |

**Paywalls, JS-rendered pages, robots:**
- Server-side fetch + Readability works only on server-rendered HTML.
- For JS-rendered pages you need a headless browser, which is heavy to self-host, or a reader service. Jina Reader's default engine runs a headless browser [S44].
- Paywalled content should not be bypassed. Store the URL, title and metadata, and let users paste text they have legitimate access to. This is a product and legal judgment, not a cited rule.
- Robots: RFC 9309 says robots.txt rules "are not a form of access authorization" [S45]. Google treats user-triggered fetchers as generally ignoring robots.txt "because the fetch was requested by a user" [S46]. Life Library fetching a single URL that the user saved is analogous. Still: identify with an honest User-Agent, rate-limit, cache, and honour opt-outs. Copyright in stored full text is a separate question for legal review (**UNVERIFIED**; no source consulted).

### C.2 YouTube captions

| Route | Can it get captions for videos you don't own? | Cost / reliability | ToS status |
|---|---|---|---|
| **YouTube Data API `captions.list`** | Lists servable, non-draft tracks on public videos with an API key [S47]. | 50 units per call; default quota 10,000 units/day [S48]. | Official. |
| **YouTube Data API `captions.download`** | **No.** "Calling this method requires permission to edit the video's captions" (OAuth scopes `youtubepartner` / `youtube.force-ssl`) [S30]. | 200 units per call [S48]. | Official, but useless for third-party videos. |
| **`youtube-transcript` (npm)** | Yes, via an unofficial endpoint. The README warns it "can be broken over the time" [S34]. | v1.3.1, MIT. Open issues include "works locally but throws YoutubeTranscriptDisabledError on Render" (#54, 2026-08) and "Could not fetch transcript" (#55) [S34]. | Violates the policies below. |
| **`youtubei.js` (YouTube.js)** | Yes. Client for YouTube's internal **InnerTube** API; not affiliated with YouTube [S35]. | v18.3.0 (2026-10-23), MIT, ~5.5k stars [S35]. Open issue: `get_transcript` returns HTTP 400 (#1102); a workaround issue suggests switching the client to "Android" (#1141) [S36]. | Violates the policies below. |
| **`mrmysql/youtube-transcript` (PHP)** | Yes (unofficial). | v0.0.7 (2026-11-03), WTFPL, ~313k Packagist installs [S43]. Reliability **UNVERIFIED**. | Violates the policies below. |

**What YouTube's terms say:**
- **YouTube Terms of Service** (effective 2023-12-15): users may not "access the Service using any automated means (such as robots, botnets or scrapers)". Exceptions are public search engines following robots.txt and prior written permission. Users also may not "access, reproduce, download…" content unless the Service expressly authorises it [S31].
- **YouTube API Services Developer Policies** forbid:
  - scraping YouTube applications, directly or indirectly (III.E.6);
  - using "any technology other than YouTube API Services to access or retrieve API Data" (III.I.14);
  - using undocumented APIs without express permission (III.D.7).
- Stored API data must be deleted or refreshed after **30 calendar days** (III.E.4.c) [S32].
- The policies do not explicitly mention captions, transcripts or AI [S32].

**Assessment:** There is no compliant, automated way to fetch transcripts of arbitrary public videos. Unofficial libraries also get blocked from datacenter IPs (see #54 above). **Recommended MVP:** store the video URL and metadata through `videos.list` (1 unit [S48]), and offer "paste transcript" (YouTube's own transcript panel lets users copy the text; **UNVERIFIED** in a primary source). Alternatively, process audio the user supplies. Any scraping approach needs an explicit risk decision.

### C.3 PDF text extraction

| Library | Language | Status | Notes |
|---|---|---|---|
| **unpdf** | JS (Node 24+, Bun, browser, Cloudflare Workers) | v2.2.3 (2026-11-26), MIT [S49] | Ships a serverless build of PDF.js. `extractText(pdf, { mergePages })` returns text per page. Its README says resource limits are your job: check `numPages` and race extraction against a timeout [S49]. **Correction 2026-12-10:** unpdf 3.0.0 declares no engine requirement and was tested working on Node 22.20 (text, metadata title, and a PDF with no text layer). |
| **pdfjs-dist (PDF.js)** | JS | v6.5.438, Apache-2.0 (npm) | Mozilla's engine; unpdf wraps it. |
| **smalot/pdfparser** | Pure PHP | v2.14.0 (2026-11-27), LGPL-3.0. "**Limited maintenance** … no active feature development" [S50] | Has a configurable decode memory limit [S50]. |
| **spatie/pdf-to-text** | PHP wrapper | v1.55.0, MIT; needs the poppler `pdftotext` binary (`poppler-utils`) [S51] | Robust; needs a server where you can install binaries (rules out pure Supabase Edge Functions). |

**Scanned PDFs:** none of the above does OCR. Cheap approach: if extracted text is empty or near-empty per page, mark the document "needs OCR" and let the user paste text. Optional self-hosted OCR: **OCRmyPDF** (Tesseract engine, 100+ languages; `-l eng+fra` shown in its README) [S52], or tesseract.js 7.0.0 (Apache-2.0, npm). Both are CPU-heavy, so they belong in a background job, not the request path.

**Backend constraint:** Supabase Edge Functions have **2 s CPU time** per request, a 256 MB memory cap, and a 150 s idle timeout [S53]. Parsing large PDFs or running Readability over big pages may exceed this. That is an inference; benchmark before committing. Laravel queues or a Node worker have no such cap.

### C.4 Paid extraction services

| Service | Free tier | Paid | Capabilities |
|---|---|---|---|
| **Jina Reader** (`r.jina.ai`; Jina is now part of Elastic) | Works without a key at 20 RPM. A new API key comes with 10M free tokens (500 RPM) [S44]. | Billed per token. The dollar price was not visible on the fetched page (**UNVERIFIED**). Premium key: 5,000 RPM [S44]. | Headless-browser rendering by default; native PDF support. The page does not mention YouTube [S44]. |
| **Firecrawl** | 1,000 credits/month, no card [S54] | Hobby $19/mo (5k credits); Standard $99 (100k); Growth $399 (500k); Scale $749 (1M) [S54] | 1 credit per page; 1 credit per PDF page; +4 credits for JSON output [S54]. |
| **Diffbot** | 10,000 credits/month (calculator shows 9,500), 1 thread [S55] | Startup $299/mo (250k credits); Plus $899/mo (1M) [S55] | Extract API: 1 credit per page, 2 credits via datacenter proxy [S55]. |

**Suggested use:** self-hosted Readability/unpdf as the default. Use Jina's free tier or Firecrawl as a fallback when Readability's output is empty or when `isProbablyReaderable` fails. Cap usage per user.

---

## Sources

All sources were accessed **2026-12-04**.

- [S1] MDN browser-compat-data, `manifests/webapp/share_target.json` – https://raw.githubusercontent.com/mdn/browser-compat-data/main/manifests/webapp/share_target.json
- [S2] MDN browser-compat-data, `api/SyncManager.json` – https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/SyncManager.json ; MDN Background Synchronization API – https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API
- [S3] MDN, `share_target` manifest member – https://developer.mozilla.org/en-US/docs/Web/Manifest/share_target
- [S4] WebKit blog, "Web Push for Web Apps on iOS and iPadOS" – https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- [S5] MDN browser-compat-data, `api/StorageManager.json` – https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/StorageManager.json
- [S6] Chrome for Developers, "Receiving shared data with the Web Share Target API" – https://developer.chrome.com/docs/capabilities/web-apis/web-share-target
- [S7] Chrome for Developers, workbox-background-sync – https://developer.chrome.com/docs/workbox/modules/workbox-background-sync
- [S8] WebKit blog, "WebKit Features in Safari 26.0" – https://webkit.org/blog/17333/webkit-features-in-safari-26-0/
- [S9] Chrome for Developers, Periodic Background Sync – https://developer.chrome.com/docs/capabilities/periodic-background-sync
- [S10] WebKit blog, "Meet Declarative Web Push" – https://webkit.org/blog/16535/meet-declarative-web-push/
- [S11] MDN browser-compat-data, `api/Clipboard.json` – https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/Clipboard.json
- [S12] WebKit blog, "WebKit Features for Safari 26.4" (2026-03-24) – https://webkit.org/?p=17862
- [S13] WebKit blog, "WebKit Features for Safari 26.6" (2026-07-27) – https://webkit.org/?p=18178
- [S14] WebKit blog, "Updates to Storage Policy" – https://webkit.org/blog/14403/updates-to-storage-policy/
- [S15] MDN browser-compat-data, `api/Window.json` (`beforeinstallprompt_event`) – https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/Window.json
- [S16] Preact homepage – https://preactjs.com/
- [S16a] web.dev, "What does it take to be installable?" – https://web.dev/articles/install-criteria
- [S17] Astro docs, Islands architecture – https://docs.astro.build/en/concepts/islands/
- [S18] Next.js docs, "How to build a PWA with Next.js" (lastUpdated 2026-11-23) – https://nextjs.org/docs/app/guides/progressive-web-apps
- [S19] SolidJS templates repo, `solid-start-v2/bare` – https://github.com/solidjs/templates/tree/main/solid-start-v2/bare
- [S20] SvelteKit docs, Service workers – https://svelte.dev/docs/kit/service-workers
- [S21] SvelteKit error reference `config_file_unsupported` (observed in build output; @sveltejs/kit 3.4.1) – https://svelte.dev/e/kit/config_file_unsupported
- [S22] htmx homepage – https://htmx.org/
- [S23] npm registry, `htmx.org` dist-tags (`latest` 2.0.11, `next` 4.0.2) – https://www.npmjs.com/package/htmx.org
- [S24] Livewire 4.x docs, Installation – https://livewire.laravel.com/docs/installation ; measured file: https://raw.githubusercontent.com/livewire/livewire/v4.4.11/dist/livewire.min.js (release v4.4.11, 2026-12-02: https://github.com/livewire/livewire/releases)
- [S25] Laravel 13.x docs, Starter Kits – https://laravel.com/docs/starter-kits
- [S26] Vite PWA guide (vite-plugin-pwa v1.2.0) – https://vite-pwa-org.netlify.app/guide/
- [S27] Livewire 4.x docs, `wire:offline` – https://livewire.laravel.com/docs/4.x/wire-offline
- [S28] Inertia docs, Server-side setup – https://inertiajs.com/server-side-setup
- [S29] Inertia docs, Client-side setup – https://inertiajs.com/client-side-setup
- [S30] YouTube Data API, `captions.download` – https://developers.google.com/youtube/v3/docs/captions/download
- [S31] YouTube Terms of Service (effective 2023-12-15) – https://www.youtube.com/static?template=terms
- [S32] YouTube API Services – Developer Policies – https://developers.google.com/youtube/terms/developer-policies
- [S34] `youtube-transcript` repo and issues (#54, #55) – https://github.com/Kakulukian/youtube-transcript ; https://github.com/Kakulukian/youtube-transcript/issues/54 ; https://github.com/Kakulukian/youtube-transcript/issues/55
- [S35] YouTube.js (youtubei.js) repo; release v18.3.0 – https://github.com/LuanRT/YouTube.js ; https://github.com/LuanRT/YouTube.js/releases
- [S36] YouTube.js issues #1102, #1141 – https://github.com/LuanRT/YouTube.js/issues/1102 ; https://github.com/LuanRT/YouTube.js/issues/1141
- [S36a] Apple, Safari 27 Release Notes (2026-09-14) – https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes
- [S37] WebKit blog, "News from WWDC26" (2026-06-08) – https://webkit.org/?p=17967
- [S38] Chrome for Developers, "Install web apps with the new HTML install element" (2026-05-12) – https://developer.chrome.com/blog/install-element-ot
- [S39] Mozilla Readability repo/README – https://github.com/mozilla/readability ; npm https://www.npmjs.com/package/@mozilla/readability
- [S40] Defuddle repo/README – https://github.com/kepano/defuddle
- [S41] fivefilters/readability.php README – https://github.com/fivefilters/readability.php
- [S42] Packagist metadata: https://packagist.org/packages/fivefilters/readability.php ; https://packagist.org/packages/andreskrey/readability.php
- [S43] Packagist, `mrmysql/youtube-transcript` – https://packagist.org/packages/mrmysql/youtube-transcript
- [S44] Jina Reader page – https://jina.ai/reader/
- [S45] RFC 9309, Robots Exclusion Protocol – https://www.rfc-editor.org/rfc/rfc9309.html
- [S46] Google, user-triggered fetchers – https://developers.google.com/crawling/docs/crawlers-fetchers/google-user-triggered-fetchers
- [S47] YouTube Data API, `captions.list` – https://developers.google.com/youtube/v3/docs/captions/list
- [S48] YouTube Data API, quota costs – https://developers.google.com/youtube/v3/determine_quota_cost
- [S49] unpdf README – https://github.com/unjs/unpdf
- [S50] smalot/pdfparser README; Packagist – https://github.com/smalot/pdfparser ; https://packagist.org/packages/smalot/pdfparser
- [S51] spatie/pdf-to-text README – https://github.com/spatie/pdf-to-text
- [S52] OCRmyPDF README – https://github.com/ocrmypdf/OCRmyPDF
- [S53] Supabase docs, Edge Functions limits – https://supabase.com/docs/guides/functions/limits
- [S54] Firecrawl pricing – https://www.firecrawl.dev/pricing
- [S55] Diffbot pricing – https://www.diffbot.com/pricing/
- Local measurements (section A.1): built 2026-12-04 from npm `latest` packages: preact 11.2.0, react 19.3.1, vue 3.5.47, solid-js 2.0.4, @solidjs/start 2.2.4, svelte 5.60.2, @sveltejs/kit 3.4.1, astro 7.4.14, next 16.5.0, @inertiajs/svelte 3.11.0, @supabase/supabase-js 2.120.0, htmx.org 2.0.11, alpinejs 3.17.6, vite 8.4.1. Versions are from the npm registry (`npm view`).
