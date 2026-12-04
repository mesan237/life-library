# Code → Product

Reports from the repository side to Product HQ. Newest first.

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
