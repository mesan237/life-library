# 20: Android share target

Status: ready-for-agent
Blocked by: 19

Spec: [M1 spec](../spec.md) story 29; P13; [UX spec](../../../UX_SPEC.md) §3.3.

## What to build

An Android user who installed the app can share a link or text from any app straight into Life Library: the Capture screen opens pre-filled, ready to capture in one tap or add a Note first.

## Acceptance criteria

- [x] The manifest declares a share target for URLs and text.
- [x] Shared content opens Capture pre-filled with the keyboard closed; a shared URL inside text is recognised as a URL Capture.
- [x] Sharing while offline queues the capture as in ticket 19.
- [x] Confirms the share target works with SvelteKit's service worker; the outcome is noted in Comments.
- [x] A Playwright test on an Android-emulated browser covers a shared URL.

## Comments

**2026-12-11, implementation notes**

- **A GET share target.** The manifest declares `share_target` with action `/capture`, method GET, and params `title`, `text` and `url`. Android then opens `/capture?title=…&text=…&url=…`, so Capture shows the shared content and the user taps Capture or adds a Note first (UX §3.3). A POST share target would have captured at once, with no chance to add a Note, and would need the service worker to handle the request body.
- **Works with SvelteKit's service worker (confirmed).** A GET share is an ordinary page load, so ticket 19's network-first handler serves it. Offline, it gets the kept Capture page. The page reads the share from `page.url` in the browser rather than from the server's `load`, so the kept copy is filled in too. Capturing it offline queues it as in ticket 19.
- **What fills the box** (`src/lib/share.ts`, `captureTextFromShare`): the `url` field when an app sends one. Otherwise, when `text` contains exactly one link (many apps send "Title https://…"), that link alone, with trailing sentence punctuation removed, so it becomes a URL Capture. Text citing several different links is kept whole as a text Capture. Without links, the text, or else the title. The title is otherwise dropped: the URL Capture names the Source from the page.
- **Keyboard closed:** nothing on Capture takes focus when it opens.
- **After an offline capture** the share parameters are removed from the address with a shallow `goto(…, { replace: true })`, so reopening Capture does not fill it again. The ticket 19 offline rule in `ConnectionBanner` ("offline navigation → full page load") now skips shallow navigations, which load nothing. Before this change it reloaded the page and the toast was lost.
- **Tests:** `share.test.ts` (6 tests: url field; one link inside text, with punctuation; the same link twice; several links; plain text and title only; reading the params). Playwright `e2e/share-target.spec.ts` on an emulated Pixel 7 covers the manifest's share target; a shared "title + link" text opening Capture with just the link, not focused, captured as a URL Capture that goes to its new Source; and an offline share queued, then sent once when back online.
- **E2E harness fixes found here:** sign-up emails are now random, because parallel tests could collide on the same millisecond. Each test, repeat and retry uses its own invitation code. The sign-up helper refills the fields until they stay, because hydration resets inputs that carry a `value=` attribute. All 7 Playwright tests passed 5 times in a row (`--repeat-each 5`).
- **Follow-up (not done, older code):** the same hydration reset can wipe what a person types on sign-up, sign-in or Capture (fields with `value={form?.…}`) if they type before the JavaScript has started, which on 3G can take a moment. Worth a small fix, for example binding the values or rendering `value` only after a failed submission.
- **Known limit:** sharing while signed out goes to sign-in, which then opens the Library, and the shared content is lost. Sessions last 30 days, so this should be rare. Carrying the share through sign-in would need a "return to" parameter on sign-in.
- **Not verified on a real phone:** the Android share sheet itself can't be automated. The user should install the app on an Android phone and share a link from Chrome and from another app (for example YouTube).

### 2026-12-12: hydration follow-up fixed

Inputs filled from the last form submission (`value={form?.…}`) are now `defaultValue`, so hydration keeps what was typed before the JavaScript started: Capture (source name, web address), Categories (rename, add), Discovery tags, Source edit (name, web address), and the auth pages since ticket 03. The server still renders the value. None of these forms uses `use:enhance`, where `defaultValue` would behave differently. Playwright `typed-before-hydration.spec.ts` holds the page scripts, types, releases them and checks each field. It failed on the old code, and it also checks the Kind and Category lists, which were already fine.
