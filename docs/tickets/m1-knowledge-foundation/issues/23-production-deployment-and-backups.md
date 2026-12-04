# 23: Production deployment and backups

Status: ready-for-human
Blocked by: 02

Spec: [M1 spec](../spec.md) stories 78–80; P6; [ARCHITECTURE](../../../ARCHITECTURE.md) (Stack, Pending decisions); [ADR 0003](../../../adr/0003-sveltekit-typescript-postgres-on-fly.md).

## What to build

The app and the worker run on Fly.io in Toronto with Fly Managed Postgres, so beta testers can be invited. Data is backed up nightly to storage separate from the database host, and AI spending has a hard limit at the provider.

Human because it needs accounts, payment details and two open decisions: the object-storage provider for backups, and logging and error monitoring.

## Acceptance criteria

- [ ] The operator chooses the object-storage provider and the logging approach; both are recorded (ADR or ARCHITECTURE update).
- [ ] App and worker are deployed to Fly.io `yyz` with Managed Postgres; migrations run on deploy.
- [ ] All secrets are in Fly secrets; none are in the repository.
- [ ] A nightly `pg_dump` goes to the separate object storage, and one restore has been tested.
- [ ] The AI provider account has a hard spending limit (about USD 10/month, P6), and the app's global cap is set below it.
- [ ] Structured logs record ids, step kinds, statuses and error categories, never user content.
- [ ] A short runbook covers deploy, rollback, restore and creating invitations.
