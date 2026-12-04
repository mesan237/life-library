# M1: Knowledge Foundation

Status: ready-for-agent

Vocabulary follows [GLOSSARY.md](../../../GLOSSARY.md). Product decisions P1–P32 are in [PRODUCT.md](../../PRODUCT.md), and ADRs 0001–0005 are in [docs/adr/](../../adr/). This spec does not override any of them; where it adds a decision of its own, the decision is listed under *Further Notes* for confirmation.

## Problem Statement

People learn useful things every day from articles, videos, podcasts, books and conversations, and most of it is lost. Saved links pile up unread. Notes apps keep text but not whether it holds up. Health and lifestyle advice is hardest of all: a confident speaker and a well-supported finding sound the same, and nothing helps a person tell them apart before acting.

A person in Montréal or Douala using a low-end phone on expensive mobile data needs:

- a way to keep what they learn in seconds, even without a connection;
- each idea broken into the specific Claims it makes;
- an honest view of how well those Claims are supported by real research;
- all of this kept private and searchable.

## Solution

Life Library M1 is an installable web app (PWA) where a user can:

- **Capture** a Discovery by typing it, or by submitting a URL (web article, PDF, or YouTube link with an optional pasted transcript). Capture works offline and, on Android, from the system Share menu.
- **Keep everything they entered, exactly as entered.** Their input is saved before any AI work starts, and AI failures never lose it.
- **Get Discoveries processed automatically.** For each one, AI pulls out its Claims, suggests a Category and Tags, writes a short Summary, and assigns each Claim a Risk level.
- **See an Evaluation of each Claim** against Evidence retrieved from OpenAlex, Europe PMC and PubMed. Each Evaluation has a labelled Verdict and a plain-language explanation, and every cited document is one that was actually retrieved.
- **Organise and find things**: review Discoveries (keep or archive), add Notes, manage Categories, Tags and Sources, and search by keyword in English or French with filters.
- **Stay in control of their data**: turn AI processing off, export everything, and delete the account with a 14-day grace period.

M1 runs as an invitation-only beta with a monthly AI quota per user.

## User Stories

### Account and access

1. As an invited person, I want to create an account with email and password using my invitation, so that I can join the beta.
2. As an invited person, I want to sign up with my Google account instead, so that I don't need another password.
3. As an uninvited visitor, I want to be told clearly that the beta is invitation-only, so that I understand why I cannot sign up.
4. As a user, I want to sign in and stay signed in on my phone, so that capturing takes seconds.
5. As a user, I want to reset a forgotten password by email, so that I don't lose access to my library.
6. As a user, I want to sign out of a device, so that others using it cannot see my library.
7. As a new user, I want to be told at sign-up that my content is sent to AI and search providers, and which ones, so that I can make an informed choice.
8. As a user, I want to turn AI processing off, so that none of my content leaves the app for AI providers.
9. As a user with AI turned off, I want every manual feature to keep working, so that I'm not punished for my privacy choice.
10. As a user, I want to set my preferred language (English or French) for AI-written text, so that Summaries and explanations are in a language I read comfortably.
11. As a user, I want to see how much of my monthly AI quota I have used, so that I'm not surprised when processing stops.
12. As a user who has reached the quota, I want capture and all manual features to keep working, with processing waiting until the quota resets or I retry, so that I never lose a Discovery.

### Manual capture

13. As a user, I want to capture a Discovery by typing a sentence or paragraph, so that I can keep an idea someone told me.
14. As a user, I want to attach an optional Source to a manual Discovery (a person, a book, a URL or something else), so that I remember where it came from.
15. As a user, I want to reuse a Source I named before (such as "Aminata" or "Why We Sleep"), so that related Discoveries are grouped by origin.
16. As a user, I want to add a Note when capturing, so that my own thoughts are kept beside the idea.
17. As a user, I want my typed text kept exactly as I wrote it, even after AI processing, so that the original is never lost or rewritten.

### URL capture

18. As a user, I want to paste a web article URL and get its Discoveries extracted automatically, so that I don't summarise it myself.
19. As a user, I want to submit a PDF link and get its Discoveries extracted, so that papers and reports are handled the same way.
20. As a user, I want to submit a YouTube link and have its title and channel saved, so that I know what the video was.
21. As a user, I want to paste a YouTube video's transcript, so that the AI can extract Discoveries from it.
22. As a user submitting a URL the app cannot read (paywall, social media, scanned PDF), I want it saved as a Source marked "content not retrievable", with my Note, so that nothing I captured disappears.
23. As a user, I want to add a Discovery by hand to a Source whose content could not be retrieved, so that I can still record what I learned from it.
24. As a user capturing a URL I captured before, I want to be told so and taken to the existing Source and its Discoveries, so that I don't create duplicates or spend quota again.
25. As a user, I want to choose "re-extract" on a Source I captured before, so that I can deliberately process it again.
26. As a user, I want extraction to keep the roughly 10 most significant Discoveries from a long Source, so that the important ideas are not buried.
27. As a user, I want a "find more" action on a Source, so that I can deliberately get further Discoveries from it.
28. As a user, I want URLs compared without tracking parameters, so that the same article shared from different apps is recognised as one Source.

### Mobile and offline capture

29. As an Android user, I want to share a link from any app straight into Life Library, so that capture takes one tap.
30. As an iPhone user, I want to paste a link into a capture screen that opens quickly, so that capture is still fast without the Share menu.
31. As a user without signal, I want to capture a Discovery or URL and have it queued on my phone, so that I don't lose the thought.
32. As a user who captured offline, I want queued captures sent automatically when I am back online or next open the app, so that I don't have to remember them.
33. As a user, I want to see which captures are still waiting to be sent, so that I know what has reached my library.
34. As a user whose offline capture was sent twice because of a flaky connection, I want only one copy in my library, so that retries never create duplicates.
35. As a user on slow mobile data, I want the app to load quickly and use little data, so that it is usable on 3G.
36. As a user, I want to install the app to my home screen, so that it opens like a native app.

### AI processing and statuses

37. As a user, I want to see whether each Discovery's processing is pending, running, completed, failed or skipped, so that I know what the AI has done.
38. As a user, I want to see why processing failed or was skipped (content not retrievable, quota reached, AI turned off, provider error), so that I know what to do next.
39. As a user, I want to retry a failed step without redoing the steps that succeeded, so that retries are quick and cheap.
40. As a user, I want my Discovery to remain fully usable while processing is pending or failed, so that AI problems never block me.
41. As a user, I want the AI to split a Discovery into its separate checkable Claims, so that each assertion can be evaluated on its own.
42. As a user, I want a Discovery that contains no checkable assertion (for example a pure opinion) to simply have no Claims, so that the app does not invent any.
43. As a user, I want a short Summary of each Discovery in plain language, so that I understand it at a glance.
44. As a user, I want the Summary and my Notes displayed so I can always tell which is which, so that I never mistake AI text for my own.
45. As a user, I want the AI to pick a Category from my own list, using "Uncategorized" when none fits, so that my organisation stays mine.
46. As a user, I want AI-suggested Tags that I can accept, remove or edit, so that tagging takes no effort but stays under my control.

### Evaluation and safety

47. As a user, I want every Claim evaluated automatically against research literature, so that I learn how well-supported it is without searching myself.
48. As a user, I want each Evaluation to show one of five Verdicts (Well supported, Some support, Mixed, Not supported, Insufficient evidence), so that the result is easy to understand without false precision.
49. As a user, I want a plain-language explanation with each Verdict, so that I understand the reasoning.
50. As a user, I want to open each piece of Evidence an Evaluation relied on (title, authors, year, link), so that I can check it myself.
51. As a user, I want "Insufficient evidence" when nothing relevant was found, never an invented verdict or citation, so that I can trust what the app says.
52. As a user, I want both sides shown when the Evidence conflicts (a *Mixed* Verdict), so that I see the real state of knowledge.
53. As a user, I want to ask for a fresh Evaluation of a Claim, so that new research can be considered.
54. As a user, I want earlier Evaluations kept and dated, so that I can see how the assessment changed.
55. As a user, I want each Claim's Risk level (Low, Elevated, High) shown clearly, so that I'm warned before acting on something risky.
56. As a user reading a High-risk Claim, I want a prominent warning to consult a health professional, so that I don't act on dangerous advice.
57. As a user, I want the app to make clear that it is not medical advice and never to invent dosages, so that its role is honest.

### Library, review and organisation

58. As a user, I want a library view of my Discoveries, newest first, so that I can browse what I have captured.
59. As a user, I want to mark a Discovery as kept or archived, so that I can triage what matters.
60. As a user, I want to see unreviewed Discoveries on their own, so that I can review new captures in one session.
61. As a user, I want to edit a Discovery's Category and Tags, so that I can correct the AI.
62. As a user, I want to add, edit and delete my own Notes on a Discovery, so that my understanding grows over time.
63. As a user, I want to delete a Discovery explicitly, with a confirmation, so that I can't delete one by accident.
64. As a user, I want to rename, add and remove Categories, starting from sensible defaults, so that the list fits my interests.
65. As a user removing a Category, I want its Discoveries moved to "Uncategorized", so that nothing is lost.
66. As a user, I want to see a Source with all the Discoveries that came from it, so that I can revisit a whole video or article.
67. As a user, I want to edit a Source's name and details, so that my Sources stay tidy.

### Search and filtering

68. As a user, I want to search my library by keyword across Discoveries, Claims, Summaries, Notes and Sources, so that I can find something I half-remember.
69. As a user, I want search to work in French and English and ignore accents (so "evenement" finds "événement"), so that I can search the way I type on my phone.
70. As a user, I want to filter by Category, Tag, Source, Verdict and review status, so that I can narrow down large libraries.
71. As a user, I want to combine a keyword search with filters, so that I can ask precise questions such as "sleep, Well supported, kept".

### Data ownership

72. As a user, I want to export all my data in one file, so that I own it and can leave at any time.
73. As a user, I want to delete my account, be offered an export first, and have 14 days to change my mind, so that deletion is safe and deliberate.
74. As a user who scheduled deletion, I want to cancel it by signing in during the grace period, so that a mistake can be undone.
75. As a user, I want everything permanently erased after the grace period, so that my right to deletion is honoured.
76. As a user, I want to be certain no other user can ever see my library, so that it is truly private.

### Operator

77. As the operator, I want to create invitations for beta testers, so that I control who joins.
78. As the operator, I want a hard cap on total AI spending, so that a bug or abuse cannot cost more than the budget.
79. As the operator, I want structured logs of failed steps that never include user content, so that I can diagnose problems without reading people's libraries.
80. As the operator, I want nightly database backups stored separately from the database host, so that data survives a provider failure.

## Implementation Decisions

### Modules

The application is one SvelteKit codebase with a web process and a worker process (ADR 0003). Domain code is organised in modules; each exposes a small set of operations, and no module touches another module's tables directly (ARCHITECTURE, principle 1). Every operation that reads or writes user data takes the acting user and scopes all access to that user.

- **Account**: invitations, sign-up and sign-in (Better Auth: email/password and Google), password reset email, user settings (AI on/off, preferred language), quota status, data export, scheduling and cancelling account deletion, and the deletion purge.
- **Library**: Captures, Sources, Discoveries, Claims (storage only), Categories, Tags, Notes, review status, deletion, duplicate detection, keyword search and filters. It owns everything the user entered and all organisation.
- **Processing**: the per-Discovery step chain (ARCHITECTURE, principle 2), the extraction run per Capture, step statuses, retries, and the job handlers the worker runs. It calls Library to store results and Evaluation to evaluate Claims.
- **Evaluation**: evidence search, the Evaluation step, Verdicts, Evidence storage, the citation check, and Evaluation history.
- **AI gateway**: the single internal interface for model calls (ARCHITECTURE, principle 4). It takes a task name, input, and output schema; chooses the provider and model from configuration; validates output with Zod; meters usage per user; and refuses calls beyond quota.

### Ports to the outside world (seam 2)

Each is an interface with a production adapter and a test fake:

- **Model provider**: behind the AI gateway (Vercel AI SDK; Gemini during development, Claude Haiku 5.5 for the beta).
- **Content fetcher**: given a URL, returns readable text plus metadata, or a typed reason it could not (not found, paywalled or blocked, unsupported type, too large, scanned PDF with no text, timeout). Production uses Mozilla Readability for HTML, unpdf for PDFs, and YouTube oEmbed for video metadata. It protects against SSRF: it resolves the host and refuses private, loopback and link-local addresses, follows at most a few redirects (re-checking each), and enforces a maximum response size and timeout.
- **Evidence search**: given search queries, returns candidate documents (stable id, title, authors, year, venue, abstract, link, provider). Production queries OpenAlex, Europe PMC and PubMed (ADR 0005).
- **Clock**: current time, for quotas, the deletion grace period and retries.
- **Mailer**: password reset and deletion confirmations (Resend).

### Capture as a stored record

The user's original input is stored verbatim as a **Capture**: typed text or the submitted URL, the optional Note, the optional pasted transcript, a client-generated idempotency key, and timestamps. A Capture is never modified. This is how invariant 1 ("what the user entered is never changed") is enforced.

- **Manual capture** creates the Capture and exactly one Discovery from it, in the same transaction. The Discovery's processing then starts.
- **URL capture** normalises the URL (lower-case host; tracking parameters such as `utm_*`, `fbclid` and `gclid` removed; fragment dropped), then looks for an existing Source with that normalised URL for this user.
  - **If a Source exists**, the user is sent to it (P18) and nothing is processed unless they choose "re-extract".
  - **Otherwise**, a new Source and the Capture are created in one transaction, and an **extraction run** is queued for the Capture.
- **The extraction run** fetches content. If the content cannot be retrieved, the run ends *skipped* with the reason recorded and the Source is marked "content not retrievable". Otherwise it asks the model for at most about 10 Discoveries. Each Discovery comes with its Claims, their Risk levels, and the content language. Each resulting Discovery then starts its own processing.
- **"Find more"** queues another extraction run for the same Source and passes the existing Discoveries, so the model skips them.
- **Idempotency key**: a Capture whose key has already been seen for that user returns the existing result instead of creating a duplicate. This makes offline retries safe.

### Processing steps and statuses

Each Discovery has these steps, each with its own status (pending, running, completed, failed, skipped) and a failure or skip reason:

1. **Claims**. For manual Discoveries, Claims and their Risk levels are extracted from the user's text. For URL Discoveries, the Claims come out of the extraction run and this step completes immediately.
2. **Categorization**: one Category from the user's list (or "Uncategorized"), plus suggested Tags.
3. **Summary**.
4. **Evaluation**: one per Claim, which can run in parallel.

The Discovery's processing status (P16) is derived from its steps:

- **failed** if any step failed;
- **running** if any step is running;
- **pending** if any step is pending;
- **skipped** if every step was skipped;
- **completed** otherwise.

Steps 2 and 3 depend only on the Discovery and can run in parallel with step 1. Each Evaluation depends on its Claim existing.

**Before each step**, the worker checks three things. If AI is turned off, or the user's quota is used up, the step is *skipped* with that reason and is not attempted. If the operator's global spending cap has been reached, the step stays *pending*.

**Retries**: transient errors (timeouts, rate limits, 5xx responses) are retried automatically, a small fixed number of times with backoff, using pg-boss's retry facility. After that the step is *failed*. Validation failures (output that does not match the schema, invented citations) are *failed* immediately, with the reason recorded. They are not retried automatically, because the same input tends to fail the same way. The user can retry any failed or skipped step, which resets only that step.

**All-or-nothing results**: a step's results are saved in the same transaction that marks the step completed. A failed step leaves no partial output (ARCHITECTURE, principle 3).

### Evaluation procedure

For one Claim:

1. **Write search queries.** The model writes up to 3 search queries, in English, since that is the main language of the literature, plus the Claim's own language when it differs.
2. **Search.** Evidence search runs the queries and keeps at most 10 unique candidate documents.
3. **Stop early if nothing came back.** The Evaluation completes with the Verdict *Insufficient evidence* and an explanation saying no relevant research was found. No further model call is made.
4. **Assess.** The model judges the Claim using only the retrieved candidates, which are identified by id. It returns:
   - a Verdict, one of the five;
   - an explanation, in the user's preferred language;
   - the ids of the candidates it relied on;
   - for a *Mixed* Verdict, which ids support the Claim and which contradict it.
5. **Validate.** The output must match the schema, and every cited id must be one of the retrieved candidates. Otherwise the Evaluation *fails* with reason "invalid output" (ADR 0001). A Verdict other than *Insufficient evidence* must cite at least one document.
6. **Save.** The Evaluation is stored with its Verdict and explanation. Each cited candidate is stored as Evidence: provider, provider id, title, authors, year, link, retrieval time, and a short excerpt of the abstract for display.

Evaluations are append-only. A fresh Evaluation creates a new row, and the newest one is shown by default.

### Risk level

Risk level is assigned per Claim when Claims are extracted, using the P12 definitions:

- **Low**: everything not covered below.
- **Elevated**: supplements, diet changes, or intense exercise.
- **High**: stopping medication, extreme fasting, or treating a medical condition.

The model is instructed to choose the higher level when unsure. In M1 the Risk level is shown with a matching warning; High shows a prominent "consult a health professional" notice. Blocking Adoption based on risk is M2.

### Search

Postgres full-text search (ADR 0003). Each Discovery has a stored language (detected at extraction, defaulting to the user's preferred language). It also has a search document built from its Capture text, Claims, Summary, Notes, Tags and Source name, using the dictionary for that language and `unaccent`. Queries are matched with accents removed, under both dictionaries. Filters (Category, Tag, Source, the latest Evaluation's Verdict on any Claim, review status) combine with the keyword match. Results are always limited to the acting user.

### Data shape (indicative)

Every table holding user data carries the owning user's id, and every query filters on it. The main records are:

- **user** and **auth** tables (managed by Better Auth);
- **invitation** and **user_settings**;
- **ai_usage**, one row per model call;
- **capture**, **source**, **discovery**;
- **category** (per user, unique name), **tag**, and the **discovery–tag** link;
- **note**, **claim**;
- **processing_step** (discovery, step kind, status, reason, attempts, timestamps), plus the extraction run on **capture**;
- **evaluation** (claim, verdict, explanation, status, model used, created at) and **evidence** (evaluation and document metadata);
- **account_deletion** (scheduled for, cancelled at).

Database constraints enforce the rules where they can: allowed values for statuses and Verdicts, a unique normalised URL per user, a unique idempotency key per user, a unique Category name per user, and foreign keys with deliberate on-delete rules.

Deleting a Discovery removes its Claims, Evaluations, Evidence, Notes and Tag links. It does not remove the Capture or the Source.

### Quota and spending

The AI gateway records every model call with its token counts and estimated cost. A user's monthly quota is a cost budget set in configuration. The quota status shown to the user is the share of that budget used this calendar month (UTC).

A separate global monthly cap protects the operator. When it is reached, all AI steps stay *pending*, nothing is lost, and the operator is alerted through the logs. A hard spending limit configured with the AI provider is the last line of defence (P6).

### Offline capture and PWA

The service worker caches the app shell. Captures made offline are written to an IndexedDB queue, each with its idempotency key. They are sent when the `online` event fires, when the app opens, and (on Android) through Background Sync.

The web app manifest declares a share target pointing at the capture endpoint. The client JavaScript budget is about 200 KB compressed on first load (P14), checked in CI.

### Privacy and security

- **Third-party data:** the disclosure page lists every third party that processes user data:
  - the AI provider;
  - the evidence APIs (they receive search queries derived from Claims);
  - Fly.io, Resend and Google sign-in.
- **AI off:** no content goes to the AI provider or the evidence APIs.
- **Logs:** they record ids, step kinds, statuses and error categories, never user content.
- **Rate limits:** sign-in and password reset are rate-limited.
- **Secrets:** they live in Fly secrets, never in the repository.
- **Export:** a single JSON document containing every record the user owns.
- **Deletion:** after the grace period, a scheduled job permanently deletes the user and all their records.

### Invitations

The operator creates single-use invitation codes with a command-line script. Sign-up, whether by password or Google, requires a valid unused code.

## Testing Decisions

**What a good test is.** It exercises behaviour through a public operation and asserts on what a user or another module could observe: returned results, stored state read back through the public operations, and statuses. It never asserts on internal function calls or SQL. Refactoring must not break good tests.

**Seam 1 + 2 (most tests).** Call module operations against a real Postgres (PGlite: a fresh database per test file, schema applied by the real migrations), with fakes for the model provider, content fetcher, evidence search, clock and mailer. The fakes are scripted per test. Covered behaviours:

- **Capture.** Manual capture; URL capture; duplicate URL with tracking parameters; idempotent replays of offline captures; unsupported URL saved as "content not retrievable"; YouTube with and without a pasted transcript.
- **Extraction.** At most about 10 Discoveries; "find more" skips existing Discoveries; "re-extract" works.
- **AI failures.** Malformed model output; output that fails the schema; missing source content; content fetcher timeouts; model refusals; transient errors retried then failed; validation failures not retried; manual retry resets only one step; the Capture and Discovery always survive any AI failure.
- **Evaluation.** Empty evidence gives *Insufficient evidence* with no model call; a cited id that was not retrieved fails the Evaluation; conflicting evidence gives *Mixed* with both sides recorded; a fresh Evaluation appends rather than replaces; the evidence search budget is respected.
- **Risk.** Risk level is stored per Claim; "higher when unsure" is applied when the model returns an uncertain flag.
- **Quota and settings.** AI off and quota reached skip steps with the right reasons; the global cap leaves steps pending.
- **Isolation.** For every operation, user B cannot read, search, change or delete user A's records.
- **Search.** French and English stemming; accent-insensitive matching; combined filters.
- **Categories and deletion.** Deleting a Category moves its Discoveries to "Uncategorized".
- **Account.** Export contains all of the user's data and none of another user's. Account deletion: grace period, cancellation, then a permanent purge (driven by the fake clock).
- **Content fetcher's own tests.** Fed local fixtures, it rejects private and loopback addresses and redirects to them, and enforces size and time limits.

**Seam 3 (a few browser tests, Playwright).** Invite sign-up and sign-in; offline capture queued and then synced; share-target capture on an Android-emulated browser; the bundle-size check.

**Not tested directly:** individual Svelte components, Drizzle query internals, prompt wording.

**Prior art:** none in this repository yet; the template's Vitest example only shows the runner setup. The first ticket sets up PGlite and the fakes as the shared test harness. That ticket must confirm that PGlite supports `unaccent` and the `french` text-search configuration; if it does not, tests use a locally installed Postgres instead.

**Gates:** typecheck, lint, unit and integration tests run on every change. A ticket is not done until they pass.

## Out of Scope

- Everything in M2 and M3: Practices, Habits, Actions, Routines, the Adoption Queue, Adoption (including blocking Adoption based on risk), Experiments, Completions, reminders and notifications, Ask My Library, related Discoveries, semantic search, insights, deep research.
- General web search as an Evidence source (ADR 0005).
- Fetching YouTube captions automatically (P5); audio transcription of podcasts or videos.
- OCR for scanned PDFs.
- Native iOS or Android apps and an iOS share extension.
- Payments, pricing and public (non-invitation) sign-up.
- A French or other non-English interface (P7: English only).
- Sharing Discoveries between users, and any multi-user collaboration.
- An admin web dashboard (invitations use a script).
- Re-evaluating Claims automatically on a schedule.

## Further Notes

**Decisions this spec adds** (all confirmed by the user on 2026-12-04; Capture is updated in GLOSSARY.md and DOMAIN_MODEL.md):

1. **Capture becomes a stored record** of the user's original input (not only the act of capturing). URL extraction status lives on the Capture; the Discoveries it produces have their own step statuses.
2. **Evaluation budget:** up to 3 search queries and up to 10 candidate documents per Claim.
3. **Transient AI errors** are retried automatically, a few times with backoff. Validation failures are not retried automatically.
4. **The monthly quota is a cost budget per user.** Its value is set during the beta, based on measured costs.
5. **The export format is JSON.**
6. **Invitations are single-use codes** created by a script.

**This spec is the M1 PRD.** There is no separate PRD document; README links here.

**Dependencies to confirm in the first tickets:** PGlite supports `unaccent` and the `french` text-search configuration; the share target works with SvelteKit's service worker; Better Auth supports invitation-gated sign-up for both password and Google sign-in.

**Product HQ approvals still pending:** P1 (public audience) and P5 (YouTube via a transcript the user pastes). If Product HQ rejects either, this spec changes.
