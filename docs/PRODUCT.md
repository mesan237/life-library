# Life Library: Product

What the product is, who it is for, and the product decisions made so far. This is the source the PRD is written from. Terms in **bold** are defined in [GLOSSARY.md](../GLOSSARY.md).

## Vision

Life Library helps people keep what they learn from everyday content, judge how well it holds up, and slowly turn a few chosen recommendations into lasting practices.

Discovery process: Learn → Capture → Understand → Verify → Experiment → Integrate → Review.

Principles: private by default, knowledge first and habits second, AI-assisted throughout, and the user always decides what gets adopted.

## Confirmed decisions

| # | Decision | Date |
|---|----------|------|
| P1 | **Audience: the app is distributed to the general public**, in Canada, Africa, and beyond, not limited to its developer. This replaces the "private single-user application" wording in the initial brief and has to be reported to Product HQ. | 2026-12-04 |
| P2 | **Platform: a responsive web app installable as a PWA**, for both iOS and Android users. Known limitation: on iOS a PWA cannot appear in the system Share menu. | 2026-12-04 |
| P3 | **One captured URL creates one Source and one or more Discoveries**, each holding its own Claims. AI creates the Discoveries automatically; the user can edit or delete them. | 2026-12-04 |
| P4 | **M1 Evaluations use retrieved Evidence only**, with a fixed search budget per Claim. See [ADR 0001](adr/0001-evaluations-cite-only-retrieved-evidence.md). | 2026-12-04 |
| P5 | **M1 sources with AI extraction**: web articles and PDFs. *Amended 2026-12-04:* YouTube videos store the link plus the title and channel (from the official oEmbed endpoint), and the user can paste the transcript to get AI extraction. Fetching captions automatically is excluded because YouTube’s terms forbid it for videos the user does not own. Any other URL is saved as a Source with the user’s notes and marked "content not retrievable". | 2026-12-04 |
| P6 | **Spending happens in stages.** Development: free AI tier with the developer's own data only, plus free scholarly search APIs and free hosting tiers. Before the first tester is invited: a paid AI model whose terms rule out training on API data, under a hard cap of about USD 10 per month. The AI provider can be changed through configuration. | 2026-12-04 |
| P7 | **Content may be French or English.** AI output follows the source's language or the user's preferred language. The interface is English only. | 2026-12-04 |
| P8 | **Delivered as a hosted service** (SaaS), starting as an invitation-only private beta with no payments. Data is separated per user from the start. See [ADR 0002](adr/0002-hosted-multi-user-service.md). | 2026-12-04 |
| P9 | **Each user has a monthly AI quota.** At the limit, no new AI work starts, but capture and every manual feature keep working. Pricing is decided before public launch. | 2026-12-04 |
| P10 | **Privacy follows a GDPR / Quebec Law 25 baseline** for every user, wherever they are; target markets include Canada and African countries. Users can export all their data and delete their account, the third parties that process data are disclosed, and AI providers must not train on API data. The baseline is checked against African data-protection laws before public launch. | 2026-12-04 |
| P11 | **AI processing is on by default**, disclosed at sign-up, and can be switched off per user. All manual features work with AI off. | 2026-12-04 |
| P12 | **Health-risk policy.** Each Claim gets a risk level. *Low*: can be adopted normally. *Elevated* (supplements, diet changes, intense exercise): can be adopted only after the user acknowledges a "consult a health professional" warning. *High* (stopping medication, extreme fasting, treating a medical condition): cannot be adopted in the app, but stays readable. The app never presents itself as medical advice and never invents dosages. The final wording needs review by Product HQ and, ideally, by someone with a medical or legal background. | 2026-12-04 |
| P13 | **Capture on mobile in M1.** iOS users paste links; Android users can capture from the system Share menu. A native wrapper with a share extension is a later-milestone option. | 2026-12-04 |
| P14 | **Built for slow connections and low-end phones.** First load stays at or under about 200 KB of compressed JavaScript and is usable on 3G. Capture works offline: captures are stored on the device and sent when the connection returns. The rest of the app requires a connection. | 2026-12-04 |
| P15 | **Sign-in uses email and password, or Google.** No SMS. Password reset works by email. | 2026-12-04 |
| P16 | **A Discovery has two independent statuses.** Processing status: pending, running, completed, failed, or skipped. Review status, set only by the user: unreviewed, kept, or archived. Deletion is a separate, explicit user action and is not a status. | 2026-12-04 |
| P17 | **Each Discovery has one Category and any number of Tags.** The Category comes from the user's own editable list, which starts with defaults. AI never creates a Category; when none fits, it uses "Uncategorized". | 2026-12-04 |
| P18 | **Capturing a URL twice is detected per user.** URLs are compared after normalization, for example with tracking parameters removed. The user is told the URL was already captured and is linked to the existing Source; extraction does not run again unless the user chooses "re-extract". Different users never see each other's captures. | 2026-12-04 |
| P19 | **Extraction proposes at most about 10 Discoveries per Source**, the most significant ones. "Find more" is a deliberate user action. | 2026-12-04 |
| P20 | **A Source is optional** and can be a URL, a book, a person, or something else. Named Sources can be reused across Discoveries. | 2026-12-04 |
| P21 | **AI processing does not depend on how a Discovery was captured.** Manual and URL Discoveries both get Claim extraction, Category and Tag suggestions, a Summary, and Evaluation, within the user's quota and only when AI is switched on. The user's original input is never changed. | 2026-12-04 |
| P22 | **Verdicts are labels, not scores.** The five Verdicts are Well supported, Some support, Mixed, Not supported, and Insufficient evidence. Each comes with a plain-language explanation and the Evidence it used. No numeric confidence is shown. | 2026-12-04 |
| P23 | **Every Claim is evaluated automatically** after extraction, within quota. Asking to evaluate again creates a new Evaluation and keeps the earlier ones as dated history. | 2026-12-04 |
| P24 | **The Understand step in M1** means an AI Summary plus the user's Notes, displayed so the two are clearly distinguishable. | 2026-12-04 |
| P25 | **Search in M1** is keyword search plus filters by Category, Tag, Source, Verdict, and review status. Semantic search waits for M3. | 2026-12-04 |
| P26 | **M2 Practice model.** A Practice is either a Habit or an Action. Adopting a Habit starts a 21-day Experiment that ends in integrate, adjust, or drop. "Newly introduced" means "in an active Experiment", so the limit of 3 counts active Experiments, and Established Habits never count. Full vocabulary in [GLOSSARY.md](../GLOSSARY.md). | 2026-12-04 |
| P27 | **A Practice inherits the highest Risk level among its Discovery's Claims.** *Extended by P41 (2026-12-12):* the AI also checks the Practice's own wording, and the higher level wins. | 2026-12-04 |
| P28 | **A Practice can be adopted when its Claims are *Not supported*,** after an explicit warning. *High* risk remains blocked. | 2026-12-04 |
| P29 | **Deleting a Discovery keeps the Practices derived from it.** They lose only the link to the Discovery. | 2026-12-04 |
| P30 | **Account deletion has a 14-day grace period.** Data export is offered first, and the user can cancel during the grace period. After it, all data is permanently deleted. | 2026-12-04 |
| P31 | **M1 Evidence comes from scholarly sources only** (OpenAlex, Europe PMC, PubMed). See [ADR 0005](adr/0005-m1-evidence-from-scholarly-sources-only.md). | 2026-12-04 |
| P32 | **AI providers.** Development uses the Gemini free tier with the developer’s own data only. The beta uses Claude Haiku 5.5 under a hard spending limit, with Gemini Flash-Lite (paid) as the alternative. Prompts are kept under 100K tokens, where pricing goes up. | 2026-12-04 |
| P33 | **M2 scope.** Practices (Habits and Actions), the Adoption Queue, Adoption with the risk and evidence checks, Experiments and their review, Completions, Routines, a Today screen, and one optional daily reminder. Ask My Library, semantic search and insights stay in M3. | 2026-12-12 |
| P34 | **Creating Practices.** The user writes a Practice, from a Discovery or on its own. On a Discovery, an on-demand "Suggest Practices" asks the AI for up to 3 suggestions (it uses quota); the user chooses which go into the Adoption Queue. Nothing is suggested automatically. | 2026-12-12 |
| P35 | **A Habit's schedule** is every day or chosen weekdays. "N times a week" and times of day come later. | 2026-12-12 |
| P36 | **Days follow the user's time zone**, detected from the browser and editable in Settings. A Completion is recorded against the user's local date. Today and the two previous days can be marked or unmarked. | 2026-12-12 |
| P37 | **Experiments.** Adopting a Habit starts an Experiment of 21 days by default (7 to 60, chosen at Adoption). On its last day it becomes *review due* and keeps counting toward the limit until reviewed. The review shows on how many scheduled days the Habit was done, with an optional note, and offers integrate (Established), adjust (change the schedule or wording; a new Experiment starts) or drop (inactive; it can go back into the Adoption Queue). No streaks are shown. | 2026-12-12 |
| P38 | **Actions** stay open until marked done. They have no due date and never count toward the limit. | 2026-12-12 |
| P39 | **The limit on active Experiments** is 3 by default; the user can set 1 to 10 in Settings. At the limit, adopting a Habit is refused with an explanation, and the Habit stays in the Adoption Queue. | 2026-12-12 |
| P40 | **Routines** are ordered groups of Habits shown together. Each Habit keeps its own schedule; a Routine has no schedule of its own. | 2026-12-12 |
| P41 | **A Practice's Risk level** is the highest of its Discovery's Claims (P27) and an AI check of the Practice's own wording, so a High-risk Practice written by hand, or edited away from its Claims, is still blocked. While the check hasn't run, or AI is off, Adoption asks for the Elevated acknowledgment. | 2026-12-12 |
| P42 | **The evidence warning (P28)** appears before Adoption when any Claim of the Practice's Discovery has a latest Verdict of *Not supported*. High risk stays blocked whatever the Verdict. | 2026-12-12 |
| P43 | **A fifth main navigation item, Today**: today's Habits grouped by Routine, active Experiments and reviews due, open Actions, and the way to the Adoption Queue. | 2026-12-12 |
| P44 | **Reminders.** One optional daily web-push reminder at a time the user chooses, saying how many Habits are left today. On iPhone it works only with the app installed (iOS 16.4 or later). No email reminders. The push services (Apple, Google, Mozilla) are listed on the services page. | 2026-12-12 |
| P45 | **Offline in M2:** marking a Completion needs a connection; only capture works offline (P14). | 2026-12-12 |
| P46 | **An adopted Practice's title is fixed.** A Habit's schedule can change at any time and affects only the days ahead. The title changes only through "adjust" at the Experiment review, which checks risk again before the new Experiment starts. | 2026-12-12 |
| P47 | **Ending early and deleting.** An active Experiment can be reviewed early. An Established Habit can be stopped at any time and becomes inactive. Deleting a Practice asks for confirmation and deletes its Experiments and Completions. | 2026-12-12 |
| P48 | **Later changes to risk or evidence never undo an Adoption.** The Practice shows the current warnings; adopting again after a drop goes through the checks again. | 2026-12-12 |
| P49 | **Reminder text gives a count only** ("2 Habits left today"), never Habit names, because it shows on the lock screen. | 2026-12-12 |
| P50 | **Lowering the limit ends nothing.** It only blocks new Adoptions until fewer Experiments are active than the limit. | 2026-12-12 |
| P51 | **M3 scope.** Semantic search, related Discoveries and Ask My Library, all built on embeddings of the user's Discoveries. Insights and advanced research (deep multi-step research per Claim, ADR 0001) move to M4. | 2026-12-12 |
| P52 | **Ask My Library answers only from the user's own library** and cites the Discoveries it used, with their Claims' Verdicts. No outside knowledge and no web search; when the library doesn't cover the question, it says so. The health-risk policy applies (no doses; High-risk Claims are named as such). It uses the monthly AI quota and is unavailable when AI is off. | 2026-12-12 |
| P53 | **Embeddings are computed by a small open multilingual model run on the app's own servers** (multilingual-e5-small, 8-bit), so the text goes to no new third party and costs nothing per use. *Measured 2026-12-12* ([research](research/m3-embeddings-measurement.md)): about 500 MB of memory and 120 ms per Discovery, so the worker moves to 1 GB. | 2026-12-12 |
| P54 | **Embeddings are stored in Postgres with the pgvector extension**, not in a separate vector database. | 2026-12-12 |
| P55 | **Semantic search and related Discoveries keep working when AI is off**, because the embedding model runs on the app's own server and nothing is sent to an AI provider. Ask My Library needs AI. | 2026-12-12 |
| P56 | **Search by meaning can be switched off on the server**, with one setting, so the hosted app can run at its M1–M2 cost. When it is on, the worker computes every embedding, including those of search queries, which the web app asks for over the private network; only the worker needs 1 GB (about USD 3 a month more). When it is off, or the worker doesn't answer, search uses words only, Related Discoveries is hidden, and Ask My Library finds its Discoveries by words. | 2026-12-13 |
| P57 | **One embedding per Discovery**, from its text and its Summary, cut at the model's limit (about 512 tokens). Notes are not included. It is computed again when the text or the Summary changes. | 2026-12-13 |
| P58 | **One search box.** Results merge word matches and meaning matches in one list; the filters (Category, Tag, Source, Verdict, review status) still apply. There is no separate mode. | 2026-12-13 |
| P59 | **Related Discoveries:** up to 5 on each Discovery screen, from the user's own library, above a closeness threshold, so a small library may show fewer or none. No AI provider call. | 2026-12-13 |
| P60 | **Ask My Library sits at the top of the Search screen**, not in the navigation, which already holds five items. | 2026-12-13 |
| P61 | **Ask My Library:** a question of up to 500 characters; the 8 most relevant Discoveries are sent in one call; the answer is in the question's language and cites the Discoveries it used. It is checked: it may cite only Discoveries sent, and any dose must appear in them. Each question uses the monthly AI quota. The last 20 questions and answers are kept, can be deleted, and are in the export. | 2026-12-13 |
| P62 | **Existing Discoveries are embedded in the background** after the deploy, with no per-Discovery status; until then, word search finds them. The model files are copied into the app when it is built, at a fixed version, so the app never depends on Hugging Face at start-up. | 2026-12-13 |
| P63 | **The services page doesn't change** (no new third party). The AI setting explains that search by meaning and Related Discoveries keep working when AI is off. | 2026-12-13 |

## Open questions

Questions still being discussed are tracked in the current grilling session and written here once answered.
