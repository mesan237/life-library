# Backups go to Backblaze B2 in Toronto, and the beta has logs but no error-monitoring service

Decided 2026-12-11 with the operator (ticket 23).

**Backups.** Every night, a scheduled Fly Machine in its own small app runs `pg_dump`, encrypts the dump with an `age` public key, and uploads it to a Backblaze B2 bucket in the CA-East (Toronto) region. A bucket lifecycle rule deletes dumps after 30 days. The private key is kept offline by the operator, never in Fly or B2, so a leaked bucket or key for the bucket exposes no user data.

Backblaze is a different company from Fly, so the backups survive a Fly failure or a lost Fly account (spec story 80). Its Toronto region keeps the data in Canada, in line with Quebec Law 25 (P10). The first 10 GB are free.

**Logs.** The web and worker processes write one JSON object per line (`src/lib/server/log.ts`), with ids, step kinds, statuses and error categories, never user content. During the beta the operator reads them with `fly logs` and Fly's log viewer. No error-monitoring service such as Sentry is added: it would be one more third party receiving data from the app, to be disclosed and reviewed, for a beta with a few invited testers.

## Considered Options

- **Tigris** (Fly's object storage): billed and managed through Fly, so a problem with the Fly account could take the backups with it.
- **Cloudflare R2**: free egress, but no Canadian region.
- **Fly Managed Postgres's own backups only**: on the Developer plan (USD 4/month) they are kept for 1 day, with no point-in-time restore.
- **Sentry's free tier**: useful stack traces, but error reports can carry request data, and it adds a third party.

## Consequences

- Restoring needs the offline `age` private key. Losing it makes every backup unreadable; the runbook says where to keep two copies.
- The B2 application key used by the backup job can also delete files (the job renames its upload once it succeeds). Object Lock on the bucket can be added later if that matters.
- Unexpected errors are logged by class name and route pattern only, without message or stack trace, because a failed query's message can carry a user's text. Investigating one means reproducing it.
- Nobody is alerted when something fails: the operator checks the logs and the bucket (see the runbook's weekly checks). Error monitoring is reconsidered before the public launch.
