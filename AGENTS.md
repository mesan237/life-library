# AGENTS.md

## Project rules

- Read `GLOSSARY.md` before naming anything; use its terms and avoid the words it lists under _Avoid_.
- Product decisions live in `docs/PRODUCT.md`. Never change an agreed decision on your own assumption: propose the change in `docs/handoffs/CODE_TO_PRODUCT.md` and wait for approval.
- Never work directly on `main`. Use a branch per piece of work (`feat/...`, `docs/...`, `fix/...`), make focused commits, review the diff before committing, and never force-push or rewrite history without permission.
- Never claim tests pass without running them.
- Do not implement M1 until the specifications and plan are approved.

## Agent skills

### Issue tracker

Issues are tracked as local markdown files under `docs/tickets/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one root `GLOSSARY.md` plus `docs/adr/`. See `docs/agents/domain.md`.
