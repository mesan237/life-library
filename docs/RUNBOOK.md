# Operations runbook

How to set up, deploy, roll back, back up, restore, and invite testers. The decisions behind it are in [ADR 0003](adr/0003-sveltekit-typescript-postgres-on-fly.md) and [ADR 0006](adr/0006-backups-on-backblaze-b2-and-logs-without-monitoring.md).

The examples use the app names `life-library` and `life-library-backup`. Fly app names are global, so you may need other names: change them in `fly.toml` (three places), in `ops/backup/fly.toml`, and in the commands below.

Steps marked **(first run: check)** were written from Fly's and Backblaze's documentation and haven't been run yet. Correct this file if one behaves differently.

## What runs where

| Piece | Where | Notes |
|---|---|---|
| Web app (`node build`) | Fly app `life-library`, process group `web` | 1 always-on Machine, 512 MB, `yyz` |
| Worker (`src/worker/main.ts`) | same app, process group `worker` | 1 Machine. It also deletes accounts whose grace period is over |
| Database | Fly Managed Postgres, Developer plan, `yyz` | 20 connections at most; see `CONNECTION_LIMITS` in `src/lib/server/db/index.ts` |
| Migrations | `release_command` in `fly.toml` | Run once per deploy, before any Machine is updated |
| Nightly backup | Fly app `life-library-backup`, a scheduled Machine | Encrypted `pg_dump` to Backblaze B2, CA-East |

## One-time setup

### 1. Accounts and limits

1. Create a Fly.io account, add a payment method, and install `flyctl`. Then run `fly auth login`.
2. In the Anthropic Console, create an API key for Life Library. On the Limits page, set a monthly spend limit of **USD 10** (P6). The app's own cap (`AI_GLOBAL_MONTHLY_CAP_USD = "8"` in `fly.toml`) stays below it, so the app stops first.
3. Create a Backblaze account, choosing the **CA East** region when you sign up. The region is fixed per account.
4. **Email (Resend).** You need your own domain: Resend only delivers to other people from a verified domain, and `fly.dev` can't be verified. In Resend, add the domain, create the DNS records it lists at your domain registrar, and wait until it shows as verified. Then create an API key with "Sending access". The sender is set as `MAIL_FROM`, for example `Life Library <hello@your-domain>`.
5. **Google sign-in.** In Google Cloud Console, create a project. Configure the OAuth consent screen: External, app name Life Library, and the scopes `openid`, `email` and `profile` only. Then create an OAuth client ID of type "Web application" with this authorised redirect URI: `https://life-library.fly.dev/api/auth/callback/google`, plus `http://localhost:5173/api/auth/callback/google` for local development. While the consent screen is in "Testing", only the test users you list there can sign in. Publish it before inviting testers; these scopes don't need Google's review.
6. **Daily reminders (web push).** Run `npx web-push generate-vapid-keys` once, on your own computer. It prints a public and a private key. Keep the pair together: a new pair cuts off every device that has reminders on, until each turns them on again. The private key is a secret. After the first deploy, check on a real Android phone (Chrome) and on an iPhone with Life Library added to the home screen (iOS 16.4 or later): in Settings, choose a reminder time a few minutes ahead, turn reminders on for the device, leave a Habit not done, and wait for "1 Habit left today". Tapping it opens Today.

### 2. Database and app

```sh
fly apps create life-library
fly mpg create --name life-library-db --region yyz --plan dev-256
```

In the Fly dashboard, open the cluster's Extensions page and enable **unaccent** and **vector** (pgvector, for search by meaning, M3). The migrations also run `CREATE EXTENSION IF NOT EXISTS unaccent` and `... vector`. **(first run: check)** whether that is enough without the toggles; if the release command fails at `CREATE EXTENSION vector`, enable it on the Extensions page and deploy again.

```sh
fly mpg attach <cluster-id> -a life-library        # sets the DATABASE_URL secret
fly secrets set -a life-library --stage \
  BETTER_AUTH_SECRET="$(openssl rand -base64 48)" \
  ANTHROPIC_API_KEY=<key from step 1> \
  RESEND_API_KEY=<key from step 4> \
  MAIL_FROM="Life Library <hello@your-domain>" \
  GOOGLE_CLIENT_ID=<from step 5> \
  GOOGLE_CLIENT_SECRET=<from step 5> \
  VAPID_PUBLIC_KEY=<from step 6> \
  VAPID_PRIVATE_KEY=<from step 6> \
  VAPID_SUBJECT="mailto:hello@your-domain"
# Optional: OPENALEX_API_KEY=<key>  NCBI_API_KEY=<key>
# Without RESEND_API_KEY and MAIL_FROM, no email is sent (logged as mail.not_sent).
# Without the two GOOGLE_ values, the Google buttons are hidden.
# Without the three VAPID_ values, daily reminders are off (logged as reminder.disabled).
```

Secrets go only into Fly. Never write them in `fly.toml`, `.env.example`, or anywhere else in the repository. `fly secrets list -a life-library` shows their names, not their values.

### 3. First deploy

```sh
fly deploy
```

The release command applies the migrations. Then the web and worker Machines start. Check:

- `fly status -a life-library` shows one `web` and one `worker` Machine, both started.
- `https://life-library.fly.dev/health` answers `ok`.
- `fly logs -a life-library` shows `worker.started` and `processing.worker_registered`.

Then create an invitation (below), sign up, and capture something to check the whole path.

### 4. Backups

**Bucket.** In Backblaze B2:

1. Create a **private** bucket, for example `life-library-backups-<something unique>`.
2. In the bucket's Lifecycle Settings, choose custom rules and add one rule for all files: hide files 30 days after upload, then delete them 1 day after hiding.
3. Create an Application Key restricted to that bucket, with Read and Write access. Note its keyID and applicationKey; Backblaze shows the key only once.

**Encryption key.** On your own computer, install [age](https://github.com/FiloSottile/age) (Windows: `winget install FiloSottile.age`), then run:

```sh
age-keygen -o life-library-backup-key.txt
```

The command prints the **public** key (`age1…`). The file holds the **private** key. Keep two copies of the file off Fly and off Backblaze, for example in a password manager and on a USB drive. Without it, no backup can be restored. Never commit it.

**Job.** Run these from the repository root:

```sh
fly apps create life-library-backup
fly mpg attach <cluster-id> -a life-library-backup
fly secrets set -a life-library-backup --stage \
  AGE_RECIPIENT=<age1… public key> \
  B2_BUCKET=<bucket name> \
  RCLONE_CONFIG_B2_ACCOUNT=<keyID> \
  RCLONE_CONFIG_B2_KEY=<applicationKey>
fly deploy ops/backup --build-only --push --image-label latest
fly machine run registry.fly.io/life-library-backup:latest \
  -a life-library-backup --region yyz --vm-memory 512 --schedule daily
```

**(first run: check)** that the scheduled Machine receives the app's secrets. Fly's documentation says every Machine of an app gets them, but only Machines created or updated after `fly secrets set`. If the backup reports a missing variable, run `fly machine update <id> -a life-library-backup --yes`.

`--schedule daily` runs about once a day, counted from when the Machine was created, not at a fixed hour. To run a backup now, start the Machine: `fly machine start <id> -a life-library-backup`. Then `fly logs -a life-library-backup` shows `backup.started` and `backup.done` with the file name and size.

Then **test a restore once** (below) and note the date in ticket 23.

## Deploy

From `main`, after CI has passed:

```sh
fly deploy
```

If a migration fails, the deploy stops and the previous version keeps running. Fix the migration, then deploy again.

## Roll back

```sh
fly releases -a life-library --image     # lists earlier releases with their image
fly deploy --image <image of the release to go back to>
```

The rollback runs the release command with the older image. The migrations already applied stay in place; migrations only move forward. This works as long as the older code still works with the newer schema. Adding tables or nullable columns is safe; removing or renaming a column is not. Write such a change in two deploys: first stop using the column, then remove it.

## Restore

Restore into a **new, empty** database, check it, then switch the app over. `restore.sh` refuses to restore over the live database.

1. Create the target database: `fly mpg create --name life-library-restore --region yyz --plan dev-256`, then enable **unaccent** and **vector** on it (Extensions page).
2. Give the backup app its address: `fly mpg attach <new-cluster-id> -a life-library-backup --variable-name RESTORE_DATABASE_URL`.
3. Open a temporary shell with the backup tools: `fly console --config ops/backup/fly.toml`. **(first run: check)** that it runs the latest image; if it doesn't, add `--image registry.fly.io/life-library-backup:latest`.
4. In that shell:
   ```sh
   cat > /tmp/key.txt          # paste the private key file's content, then Ctrl-D
   rclone lsl "b2:$B2_BUCKET"  # pick the backup, usually the newest
   restore.sh <file name> "$RESTORE_DATABASE_URL" /tmp/key.txt
   exit                        # destroys the temporary Machine and the key copy
   ```
   `restore.sh` ends by printing row counts: users, captures, discoveries, claims and applied migrations. Compare them with the live database if it is still reachable.
5. **For a test:** destroy the new cluster (`fly mpg destroy <new-cluster-id>`), then `fly secrets unset RESTORE_DATABASE_URL -a life-library-backup`.
6. **For a real recovery:** point both apps at the new cluster. `fly secrets unset DATABASE_URL -a life-library`, then `fly mpg attach <new-cluster-id> -a life-library`, which restarts the Machines with the new secret. Do the same for `life-library-backup`.

## Search by meaning (M3)

Search by meaning, Related Discoveries and the way Ask My Library finds Discoveries all use embeddings (P53–P56). They are **off** by default, so hosting costs stay as in M1–M2: search then uses words only.

**To turn it on**, in one deploy:

1. Set the secret the web app sends to the worker's embedding endpoint: `fly secrets set -a life-library --stage EMBEDDINGS_SECRET="$(openssl rand -base64 48)"`.
2. In `fly.toml`, set `EMBEDDINGS = "on"` under `[env]`, and the worker's `[[vm]]` memory to `"1gb"` (about USD 3 a month more). The web Machine stays at 512 MB.
3. `fly deploy`. The image already holds the model files, pinned and checked by `scripts/fetch-model.mjs`.
4. `fly logs -a life-library`: the worker logs `retrieval.embeddings` with `setting: "on"` and `retrieval.endpoint_listening`, then `retrieval.embeddings_swept` every two minutes while it embeds the existing library, up to 50 Discoveries a run.
5. Search for something: the worker logs `retrieval.endpoint_embedded`. If the web app logs `retrieval.query_embedding_failed` instead, it can't reach the worker at `http://worker.process.life-library.internal:8081` (**first run: check**); search still works, by words only. `EMBEDDINGS_URL` overrides the address.
6. `fly machine status` for the worker: memory stays under 1 GB. **(first run: check)** how long the existing library takes, and the time per Discovery on the shared CPU.

**To turn it off**, set `EMBEDDINGS = "off"` and the worker back to `"512mb"`, then deploy. The embeddings stay in the database and are used again if it is turned back on; a Discovery whose text changed meanwhile is caught by the sweep.

## Invite testers

```sh
fly ssh console -a life-library -C "sh -c 'cd /app && node --import tsx scripts/create-invitations.ts 5'"
```

**(first run: check)** that the SSH session has the app's secrets (`DATABASE_URL`); the script says so if it does not.

This prints 5 single-use codes, between 1 and 100 per run. Send each tester one code. Sign-up needs a valid unused code.

A tester who forgets their password uses "Forgot your password?" on the sign-in page. The link works for 1 hour, once.

## Logs

`fly logs -a life-library` (web and worker) and `fly logs -a life-library-backup`. Fly's dashboard also has a log viewer. Each line is a JSON object with an `event` and ids, statuses, counts or error categories. User content is never logged, and unexpected errors are logged by class name and route only (ADR 0006).

Events that need attention:

| Event | Meaning |
|---|---|
| `ai.global_cap_reached` | This month's AI spending reached `AI_GLOBAL_MONTHLY_CAP_USD`. AI steps wait until next month. Raise the cap only if the provider limit allows it |
| `web.start_failed`, `web.request_failed` | The web app couldn't start (often the database) or a request failed unexpectedly |
| `worker.uncaught_exception`, `worker.unhandled_rejection`, `worker.pg_boss_error` | The worker crashed or lost its queue. Fly restarts a crashed worker |
| `reminder.run` | Every 15 minutes: how many reminders were due, sent, gone (the device's subscription was deleted) and failed |
| `reminder.send_failed` | A push service refused or didn't answer, with its HTTP status or error class. Not retried that day |
| `reminder.disabled` | The VAPID keys aren't set, so no reminder is sent |
| `retrieval.embeddings` | At worker start: whether search by meaning is `off`, `on` or `fake` |
| `retrieval.endpoint_listening`, `retrieval.endpoint_embedded` | The worker's embedding endpoint started; it embedded a search's words (count and time only) |
| `retrieval.query_embedding_failed` | The web app didn't get a search's embedding in 2 seconds (HTTP status or error class); that search used words only |
| `retrieval.embeddings_secret_missing` | `EMBEDDINGS` is "on" but `EMBEDDINGS_SECRET` isn't set: search uses words only |
| `retrieval.embeddings_swept` | The sweep embedded Discoveries whose embedding was missing or stale: how many it checked and saved |
| `account.purge_failed` | An account past its grace period couldn't be deleted. The next sweep retries it |
| `mail.send_failed` | Resend refused or didn't answer (`status` or `category` says which). Check the API key and the domain in Resend |
| `mail.not_sent` | `RESEND_API_KEY` or `MAIL_FROM` is missing: emails are not sent |
| `backup.failed` | Last night's backup didn't complete. Nothing was renamed to a final `.dump.age` name |

## Weekly checks

Nobody is alerted automatically during the beta. Once a week:

1. Run `rclone lsl b2:<bucket>`, or check the Backblaze web console: there is a `.dump.age` file from the last day or two, and no growing pile of `.partial` files.
2. Search `fly logs -a life-library` for `"level":"error"`.
3. In the Anthropic Console, check this month's spending against the USD 10 limit.
