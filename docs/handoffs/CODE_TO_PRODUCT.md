# Code → Product

Reports from the repository side to Product HQ. Newest first.

---

## 2026-12-04: M1 specification written

### Needs approval

**Health and evidence wording (P12).** Please review, ideally with someone with a medical or legal background:

- the Risk level messages and the "not medical advice" notice ([UX spec §5.2–5.3](../UX_SPEC.md#5-wording));
- the Verdict meanings shown to users ([UX spec §5.1](../UX_SPEC.md#51-verdicts)) and the rubric the AI uses to choose a Verdict ([AI spec §3.6](../AI_SPEC.md#36-assess_claim-evaluation-stage-2));
- the Risk level definitions given to the AI ([AI spec §3.7](../AI_SPEC.md#37-risk-level-part-of-31-and-32)).

P1 and P5 from earlier reports still await approval.

### Completed

- M1 spec, which also serves as the M1 PRD ([spec](../tickets/m1-knowledge-foundation/spec.md)), the [UX spec](../UX_SPEC.md) and the [AI spec](../AI_SPEC.md). The product owner confirmed every decision they add.
- A Capture is now a stored record of exactly what the user entered, and a Discovery may have zero Claims ([GLOSSARY](../../GLOSSARY.md), [DOMAIN_MODEL](../DOMAIN_MODEL.md)).
- Safety rules are enforced in code, not only in prompts: an uncertain Risk level is raised by one, and an Evaluation that mentions a dose not found in the Claim or its Evidence is rejected.

### Tests

No application code yet; nothing new to run.

### Recommended next step

Split M1 into implementation tickets. The first ticket sets up tooling: SvelteKit scaffold, lint fix, PGlite test harness and fakes.

---

## 2026-12-04: Phase D, technology stack chosen

### Needs approval

**P5 was amended.** Automatically fetching YouTube captions is excluded from M1: YouTube's API gives captions only to people who can edit the video, and the unofficial tools break YouTube's terms. YouTube links now keep the title and channel, and the user can paste the transcript to get AI extraction. The product owner accepted this; Product HQ should confirm it.

### Completed

- Three research reports, with their key claims checked again against official sources ([docs/research/](../research/README.md)).
- Stack accepted: SvelteKit full-stack TypeScript, Postgres, pg-boss, Better Auth, Vercel AI SDK, hosted on Fly.io in Toronto ([ADR 0003](../adr/0003-sveltekit-typescript-postgres-on-fly.md)).
- The Effect library is dropped ([ADR 0004](../adr/0004-no-effect-library.md)).
- M1 Evidence comes from scholarly sources only: OpenAlex, Europe PMC, PubMed ([ADR 0005](../adr/0005-m1-evidence-from-scholarly-sources-only.md)).
- AI providers: Gemini's free tier during development, Claude Haiku 5.5 for the beta (P32).

### Risks

- **Latency for African users:** the server is in Toronto, and Fly offers no managed Postgres in Africa. Keeping the bundle small (P14) reduces the impact.
- **Fly Managed Postgres backup retention is not documented.** We will also take our own nightly backups.

### Recommended next step

Write the M1 specification: PRD, UX spec, AI spec, and tickets.

---

## 2026-12-04: Session 1, foundation and product discovery

### Needs approval

**P1 changes the brief.** The initial brief described a "private single-user application". The product owner has since decided that Life Library will be **distributed to the general public** (Canada, Africa, and beyond) as a hosted service ([ADR 0002](../adr/0002-hosted-multi-user-service.md)). The following now become M1 requirements:

- authentication, with each user's data kept separate;
- a monthly AI quota per user;
- data export and account deletion, plus disclosure of the third parties that process user data, following a GDPR / Quebec Law 25 baseline;
- a policy for health claims by risk level (P12), whose user-facing wording needs Product review and, ideally, medical or legal review;
- low-bandwidth and offline-capture requirements (P14).

These additions make M1 noticeably larger than in the brief. **Please confirm that the larger M1 is accepted**, or say which items should move to a later milestone.

### Completed

- Repository set up: git, `main` branch, `docs/foundation` working branch, engineering skills configured.
- Product grilling, rounds 1–4: decisions P1–P26 in [PRODUCT.md](../PRODUCT.md).
- Vocabulary in [GLOSSARY.md](../../GLOSSARY.md); draft [DOMAIN_MODEL.md](../DOMAIN_MODEL.md).
- ADR 0001: Evaluations cite only retrieved Evidence. ADR 0002: hosted multi-user service.

### Tests

There is no application code yet. The template's own checks: typecheck passes and the tests pass (2 of 2). Lint is broken (the `typescript-eslint` and `@eslint/js` packages are missing); it will be fixed once the stack is chosen.

### Open questions

- The four open domain questions in DOMAIN_MODEL.md: Practice risk inheritance, adopting a Practice against the evidence, deleting a Discovery that has Practices, account-deletion grace period.
- M2 questions: reminder channels (web push on iOS needs the installed PWA), how Habits are scheduled, time zones.

### Risks

- **PWA on iOS:** no capture from the Share menu (accepted for M1, P13).
- **YouTube captions** are fetched through unofficial methods that can break without warning.
- **Free AI tiers** may allow training on submitted data; they are acceptable only for the developer's own data (P6).

### Recommended next step

Investigate the technology stack (Phase D), with a recommendation and ADRs for the database, backend, AI integration, and hosting.

## 2026-12-11: account deletion (ticket 22), for information

P30 says that after the grace period "all data is permanently deleted". As built (approved by the user), the purge deletes the account and everything it owns, with one exception: **AI usage records are kept without any link to the user.** They hold only task name, model, token counts, cost and time, so that this month's global spending cap (USD 8 a month) is still counted correctly. They contain no user content and can't be traced back to the person. Please confirm this reading of P30, or say if usage records must be deleted too (the global cap would then undercount for up to a month after a deletion).

Also: the deletion confirmation email is composed but not delivered until Resend is connected (ticket 03).

## 2026-12-12: M2 (Practices) decisions and wording, for review

The operator accepted two decision rounds for M2: **P33–P50** in [PRODUCT.md](../PRODUCT.md) (P27 is extended by P41). The draft M2 spec is [tickets/m2-practice/spec.md](../tickets/m2-practice/spec.md); its "Decisions this spec adds" are implementation choices awaiting the operator's approval.

Please review:

- **User-facing wording** in [UX_SPEC.md §7.8](../UX_SPEC.md): the High-risk block, the Not-supported warning, the Experiment limit, the reminder text, and the iPhone reminder note. The Elevated message is reused from §5.2 unchanged.
- **The services page line** for push services (§7.10).
- **AI tasks** `suggest_practices` and `assess_practice_risk` in [AI_SPEC.md §3.8–3.9](../AI_SPEC.md), in particular the categories that make a Practice High (medication, fasting, treating a medical condition).

Nothing in M2 is implemented yet.

## 2026-12-13: M3 (Ask and search) decisions and wording, for review

M2 is built and merged. The operator accepted two decision rounds for M3: **P51–P63** in [PRODUCT.md](../PRODUCT.md). The draft M3 spec is [tickets/m3-ask-and-search/spec.md](../tickets/m3-ask-and-search/spec.md); its "Decisions this spec adds" await the operator's approval.

For Product HQ:

- **Scope change:** insights and advanced research move from M3 to M4 (P51), to keep within the AI budget.
- **No new third party:** embeddings are computed by an open model on the app's own server (P53), measured in [research/m3-embeddings-measurement.md](../research/m3-embeddings-measurement.md). Search by meaning can be switched off on the server; turning it on adds about USD 3 a month of hosting (P56).
- **Please review the wording** in [UX_SPEC.md §8](../UX_SPEC.md) (Ask My Library messages and the Settings line), and the `ask_library` rules in [AI_SPEC.md §3.10](../AI_SPEC.md): Answers come only from the user's Discoveries, report Verdicts as recorded, name High-risk Claims as such and never give a dose. As with P12, this needs review by someone with a medical or legal background.

Nothing in M3 is implemented yet.
