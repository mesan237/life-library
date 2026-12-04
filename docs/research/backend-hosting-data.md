# Backend, hosting and data options for Life Library

Researched 2026-12-04. All claims below were checked against vendor pricing pages or official documentation on that date (see [Sources](#sources)). Items marked **UNVERIFIED** could not be confirmed from a primary source. Prices are in USD unless stated otherwise.

## Summary

**Recommendation: a TypeScript backend (Hono on Node, using the repo's strict TS + Effect template), with Postgres, pg-boss for jobs and Better Auth, hosted on Fly.io in Toronto (`yyz`) with Fly Managed Postgres in the same region. Send email through Resend and add a nightly `pg_dump` to object storage.**

How this meets each requirement:

| Requirement | How the recommended stack meets it |
|---|---|
| Hosting in Canada or the EU | Fly has a Toronto region (`yyz`) that supports Managed Postgres [S14]. App, workers and database all stay in Canada with one provider. |
| Strict per-user isolation | Every table carries `user_id`, and the app scopes queries by it. Postgres RLS adds a second layer: the app connects as a non-owner role and sets the user id per transaction. Table owners and `BYPASSRLS` roles skip RLS unless `FORCE ROW LEVEL SECURITY` is set [S30]. |
| Email + password and Google sign-in, password reset by email | Better Auth supports email/password sign-up, `sendResetPassword` and email verification [S23], plus Google through `socialProviders.google` [S24]. Lucia was deprecated in March 2025 [S25], and Auth.js "is now part of Better Auth" [S26]. |
| Slow AI jobs with retries and visible failures | pg-boss keeps jobs in Postgres and supports retries with exponential backoff, dead-letter queues and cron. It uses `SKIP LOCKED` and needs Node 22.12+ and Postgres 13+ [S27]. The worker is an ordinary long-running process with no platform runtime cap, unlike Supabase Edge Functions (150 s Free / 400 s paid) [S18] or Laravel Cloud Flex queues (90 s) [S9]. Job state is in SQL, so the UI can read it directly. |
| English + French full-text search | Postgres has built-in `english_stem` and `french_stem` Snowball dictionaries and supports a custom `unaccent + french_stem` configuration [S31][S32]. A per-row config column lets one index hold both languages [S33]. Fly MPG supports `unaccent` and `pg_trgm` [S15]. |
| Data export and account deletion | Plain SQL in one database you control: export with `SELECT … WHERE user_id = $1`, delete with `ON DELETE CASCADE`. Nothing user-facing lives in a third-party auth store. |
| $0 during development | Run Postgres locally. Neon Free (no card, 0.5–1 GB per project) can serve as a shared dev or preview database [S6]. Fly gives $5 of usage a month once a card is added [S12]. |
| Very low cost for a small beta | Fly MPG Developer is $4/month [S13]. A `shared-cpu-1x` machine costs $2.19 (256 MB) or $3.69 (512 MB) a month [S12]. Web plus worker plus database comes to about $10/month before the $5 monthly credit, so roughly $5/month net. Resend Free covers 3,000 emails a month (100 a day) [S35]. |
| Backups | Fly MPG says "All plans include high availability and backups" [S13], but its retention and PITR window are **UNVERIFIED**. Add a nightly `pg_dump` to object storage as a backup you control. |

**Main trade-off.** More assembly than Laravel: auth screens, the job dashboard and admin pages must be built by you. In return you reuse the repo template, keep everything in Canada, avoid runtime caps on AI jobs and stay near $5/month.

**Runner-up: Laravel 13 on Laravel Cloud.** It includes the most features, but has two problems for this product:

- Laravel Serverless Postgres has no Canadian region, only US, Frankfurt, London, Singapore and Sydney [S10]. Data would sit in the EU (Frankfurt). Laravel Cloud *compute* does offer Canada (Central) [S7].
- Starter-plan managed queues run Flex workers only, and Flex jobs are capped at 90 s. Pro workers with no fixed limit need Growth ($20/month + usage) [S9]. Starter itself is $5/month after a free first month, not $0 [S7].

Choose it if Laravel productivity (Fortify auth screens, Socialite, failed-job tooling) matters more than Canadian residency and the repo's TS template.

**Third option: Supabase in `ca-central-1`.** It covers auth, RLS, queues and cron, but:

- Free projects pause after 1 week of inactivity and have no backups [S1][S20].
- Backups start with Pro at $25/month, which keeps daily backups for 7 days. PITR adds $100/month per 7 days [S1][S20].
- Edge Functions cap wall-clock time at 150 s (Free) or 400 s (paid) [S18], so long AI jobs would need a separate worker anyway.
- The built-in email service sends only to team members, at about 2 per hour, so you must set up custom SMTP [S21].

Not recommended: Cloudflare D1 / Turso (section A4).

---

## A. Backend architecture candidates

### A0. Head-to-head comparison

| | A1 Laravel 13 (Cloud or Forge+VPS) | A2 TS/Node + pg-boss + Better Auth (Fly.io) | A3 Supabase (+ worker) | A4 Cloudflare Workers + D1 / Turso |
|---|---|---|---|---|
| Fit with requirements | Strong on features; Canadian Postgres missing on Cloud | Strong; everything in Canada | Strong on auth/RLS; weak for long jobs and $0 backups | Weak: SQLite FTS has no French stemming; no RLS |
| Auth (password, Google, reset) | Built in: Fortify starter kits + Socialite [S3][S4] | Better Auth [S23][S24] | Built in; custom SMTP required [S21][S22] | Build or add a library |
| Background AI jobs | Queues with tries, backoff, timeouts, failure handling [S5]; Cloud Flex jobs capped at 90 s [S9] | pg-boss: retries, DLQ, cron [S27]; no runtime cap | pgmq Queues [S19]; Edge Functions 150/400 s [S18] | Queues: 10k ops/day free, 24 h retention [S41] |
| Per-user isolation | App-level policies; RLS possible but not the norm | App scoping + RLS | RLS with `auth.uid()` built in [S29] | App-level only |
| EN+FR full-text search | Postgres (EU on Cloud) | Postgres | Postgres (`unaccent` **UNVERIFIED** on Supabase) | FTS5 Porter stemmer is English-only [S38] |
| Dev cost | $0 locally; Cloud $5/mo after first month [S7] | $0 (local + Neon Free) | $0 (Free, pauses) | $0 |
| Beta cost (approx.) | Cloud ≈ $5–10/mo; Forge $12/mo + VPS [S11] | ≈ $5–10/mo | $25/mo for backups | ≈ $0–5/mo |
| Maintenance | Low on Cloud; medium on Forge+VPS (OS patching) | Low–medium | Low | Low |
| Unneeded complexity | Low | Medium (you assemble the parts) | Medium (RLS-everywhere model, two runtimes for long jobs) | High (workarounds for FTS and isolation) |

### A1. Laravel (current major: 13)

**Version.** Laravel 13 was released on March 17, 2026. It requires PHP 8.3–8.5 and gets security fixes until March 17, 2028. Laravel 12 gets security fixes until February 24, 2027 [S2]. Laravel 13 adds the first-party AI SDK, queue routing, and `#[Tries]`, `#[Backoff]`, `#[Timeout]` and `#[FailOnTimeout]` job attributes [S2].

**Auth.**
- The React, Svelte, Vue and Livewire starter kits use Laravel Fortify. They include login, registration, password reset, email verification and 2FA [S3].
- Socialite supports Google out of the box [S4].
- A WorkOS AuthKit variant offers social login and passkeys [S3]. It adds an external identity provider, which is not needed here.

**Queues.**
- Drivers: `database` (the default for new apps), Redis, SQS and Beanstalkd [S5].
- Jobs run once by default. Set `#[Tries]`, `#[MaxExceptions]`, backoff arrays and `#[Timeout]` (default 60 s). The timeout should be less than `retry_after` [S5].
- Horizon manages Redis queues only [S5].
- With the database driver on Postgres, no Redis is needed. That is the simplest setup at this scale.

**Hosting options for Laravel.**

| Option | Price | Regions (Canada / EU) | Jobs | Backups | Notes |
|---|---|---|---|---|---|
| Laravel Cloud Starter | $5/mo + usage, $5 usage credit included, first month free [S7] | Compute: Canada (Central), Frankfurt, Ireland, London… [S7]. **Serverless Postgres: no Canada** [S10] | Managed queue: 1 per env, Flex only, max 90 s/job, max 3 workers [S9] | Postgres PITR configurable 0–30 days, billed as storage [S10] | Flex 512 MiB is capped at $6/mo [S7]. Postgres is $0.106/h × CU, storage $0.50/GB-mo (docs example) [S8]. Queue ops $1 per 1M [S9]. |
| Laravel Cloud Growth | $20/mo + usage [S7] | Same | Pro queue workers, no fixed runtime limit [S9] | Same | Needed for AI jobs over 90 s on managed queues. |
| Laravel Cloud workers | — | — | Self-managed `queue:work` on an app or worker cluster; jobs stop when the environment scales to zero [S9] | — | Worker clusters are Growth+ only [S7]. |
| Forge + VPS | Forge Hobby $12/mo, Growth $19, Business $39 [S11] | Depends on VPS (e.g. OVH Canada, Hetzner EU) | Run your own workers | Forge database backups are **Business plan only** ($39) [S11] | You patch the OS. VPS cost is extra. |
| Fly.io / Railway / Render | See the A2 hosting table | | | | Laravel runs as a container on each. |

### A2. TypeScript/Node backend

- **Framework.** Hono is "a small, simple, and ultrafast web framework built on Web Standards". It runs on Node.js, Bun, Deno, Cloudflare Workers and others [S36]. Fastify was not separately verified. Either works.
- **Auth library.**
  - **Better Auth**: email/password, `sendResetPassword`, email verification [S23] and Google [S24].
  - **Lucia**: deprecated March 2025 [S25].
  - **Auth.js**: "is now part of Better Auth" and links a migration guide [S26]. Use Better Auth.
- **Job queue.**
  - **pg-boss** [S27]. Requires Node 22.12+ or Bun, and Postgres 13+. Latest version not shown on the page (**UNVERIFIED**).
  - **Graphile Worker** [S28]: a Postgres job queue in Node. Offers retries with exponential backoff, LISTEN/NOTIFY for millisecond pickup, and cron.
  - Either keeps jobs in the same Postgres database, so no Redis is needed.

**Hosting for a Node app.**

| Host | Free tier | Cheapest paid | Canada | EU | Backups |
|---|---|---|---|---|---|
| Fly.io | $1 credit without a card; $5/mo usage with a card; up to 3 Machines [S12] | `shared-cpu-1x` 256 MB $2.19/mo, 512 MB $3.69/mo; volumes $0.15/GB-mo [S12]; MPG Developer $4/mo (5 GB max) [S13] | **`yyz` Toronto, with MPG** [S14] | `ams` (MPG), `fra` (MPG), `cdg`, `arn` [S14] | Volume snapshots daily by default, 5-day retention, first 10 GB free [S12]. MPG "includes … backups"; retention **UNVERIFIED** [S13] |
| Railway | Free: $5/mo credit, 1 vCPU / 0.5 GB, services sleep after 5–10 min idle [S16] | Hobby $5/mo incl. $5 usage; ~$20/vCPU-mo, ~$10/GB RAM-mo [S16] | **None** (US, Amsterdam, Singapore) [S17] | Amsterdam [S17] | Volume backups: daily kept 6 days, weekly 27, monthly 89; which plans get them is **UNVERIFIED** [S42] |
| Render | Web service spins down after 15 min idle; 750 h/mo; free Postgres 1 GB, expires after 30 days, no backups [S43] | Compute $7/mo (512 MB); Postgres from $6/mo (256 MB) [S44] | **None** [S45] | Frankfurt [S45] | PITR 3 days (Hobby workspace) or 7 days (Pro+); none on free [S46] |
| Hetzner Cloud VPS | — | From €5.49/mo excl. VAT [S47] | **None** (DE, FI, US, SG) [S47] | Germany, Finland [S47] | 7 backup slots per server [S48]; price **UNVERIFIED** |
| OVHcloud VPS | — | VPS-1 from $6.20/mo (CAD storefront): 2 vCores, 4 GB RAM, 40 GB NVMe; daily backup with 7-day rolling retention included [S49] | OVH runs Beauharnois (BHS) and Toronto (TOR) for Public Cloud [S50]; **VPS availability in Canada UNVERIFIED** | Several EU regions [S50] | As noted under cheapest paid |

### A3. Supabase

| Item | Detail |
|---|---|
| Free tier | 500 MB database, 50,000 MAU, 5 GB egress, 1 GB file storage, 500k Edge Function invocations, 2 active projects. **Paused after 1 week of inactivity** [S1]. A paused project can be restored from Studio for 1 year [S51]. No automatic backups; Supabase recommends regular `db dump` exports [S20]. |
| Paid | Pro from $25/mo with a $10 compute credit; daily backups kept 7 days. PITR $100/mo per 7 days of retention [S1][S20]. |
| Regions | **Canada (Central) `ca-central-1`** (specific region only); EU: Ireland, Paris, Frankfurt, Stockholm (plus London and Zurich, outside the EU). The region can't be changed after creation [S52]. |
| Auth | Email and Google [S22]. The default mailer sends only to team members at ~2 messages/hour, so custom SMTP is required for production [S21]. |
| RLS | Policies like `(select auth.uid()) = user_id`. Index `user_id`. The secret/service key bypasses RLS [S29]. |
| Queues / cron | Queues are built on pgmq and deliver each message exactly once within a visibility window. RLS applies to consumers [S19]. Cron (pg_cron) can run SQL or HTTP calls to Edge Functions, every second up to yearly. Keep at most 8 concurrent jobs, each under 10 minutes [S53]. |
| Long AI jobs | Edge Functions: 256 MB memory, 150 s wall clock (Free) / 400 s (paid), 2 s CPU per worker. Background tasks (`EdgeRuntime.waitUntil`) share these limits [S18][S54]. Long or retry-heavy AI work belongs in an external worker (e.g. Node on Fly) that reads pgmq. That means two runtimes. |

### A4. Cloudflare Workers + D1, and SQLite/Turso

| | Cloudflare D1 | Turso |
|---|---|---|
| Free / price | Free: 5M rows read/day, 100k rows written/day, 5 GB. Paid: $0.75/GB-mo beyond 5 GB [S39] | Free: 100 DBs, 5 GB, 500M rows read/mo, 1-day PITR. Developer $4.99/mo [S55] |
| Full-text search | FTS5 is supported [S37]. FTS5's Porter stemmer "is designed for use with English language terms only". `unicode61 remove_diacritics 2` strips accents but gives no French stemming [S38]. | FTS not mentioned on pricing page (**UNVERIFIED**) |
| Per-user isolation | No row-level security found in D1 docs [S37]; app-level only | **UNVERIFIED**; no RLS in SQLite |
| Residency | Jurisdictions `eu`, `fedramp`, `us`. **No Canada option**; location hints are not guarantees [S40] | Regions not on pricing page (**UNVERIFIED**) |
| Queues | Free: 10,000 ops/day, 24 h retention [S41] | — |

**Verdict.** Both fail the French-search requirement without extra work, and isolation is app-only. Not a fit.

---

## B. Database

### B1. Postgres full-text search, English + French

The current docs are for PostgreSQL 19 [S31].

- Built-in Snowball dictionaries exist for English and French [S31].
- `unaccent` is a filtering dictionary and a **trusted** extension, so non-superusers with `CREATE` privilege can install it [S32]. The documented French configuration:

  ```sql
  CREATE EXTENSION IF NOT EXISTS unaccent;
  CREATE TEXT SEARCH CONFIGURATION fr ( COPY = french );
  ALTER TEXT SEARCH CONFIGURATION fr
    ALTER MAPPING FOR hword, hword_part, word WITH unaccent, french_stem;
  ```
  [S32]. Do the same for English (e.g. `en_unaccent` with `english_stem`).
- **Mixed languages.** Store a `regconfig` per row and index `to_tsvector(config_name, body)`. This "allows mixed configurations in the same index". Alternatively use a stored generated `tsvector` column with a GIN index [S33]. Note: `unaccent()` is STABLE, not IMMUTABLE, so it can't go directly into an expression index. Putting it inside a text search configuration avoids this. This note is from general knowledge and is **UNVERIFIED** on the fetched page.
- `unaccent` support by provider:

  | Provider | `unaccent` |
  |---|---|
  | Fly MPG | Yes [S15] |
  | Neon | Yes, v1.1 on PG14–19 [S56] |
  | Supabase | **UNVERIFIED** (the extensions page does not list it [S57]) |

### B2. Row Level Security

- Once RLS is enabled, rows are denied by default unless a policy allows them [S30].
- Superusers and `BYPASSRLS` roles always bypass RLS. Table owners also bypass it unless `ALTER TABLE … FORCE ROW LEVEL SECURITY` is set [S30].
- **For A1/A2.** Connect as a non-owner role. In each request transaction, run `SET LOCAL app.user_id = …`. Policies then check `user_id = current_setting('app.user_id', true)::uuid`. This is defence in depth on top of app-level scoping.
- **For A3.** Supabase's `auth.uid()` pattern is native. Wrap it as `(select auth.uid())` and index `user_id` [S29].

### B3. Managed Postgres options

| Provider | Free tier | Cheapest paid | Canada | EU | Backups / PITR |
|---|---|---|---|---|---|
| Neon | 100 projects; 100 CU-h/project; 0.5 GB/project; scale-to-zero after 5 min (can't be disabled); 5 GB egress [S6] | Launch: usage only, $0.106/CU-h, $0.35/GB-mo [S6] | **None** [S58] | Frankfurt; London (non-EU) [S58] | Free: 6 h history. Launch: up to 7 d. Scale: up to 30 d [S6] |
| Supabase | 500 MB; pauses after 1 week inactive [S1] | Pro $25/mo [S1] | **`ca-central-1`** [S52] | Ireland, Paris, Frankfurt, Stockholm [S52] | Free: none. Pro: 7 daily. PITR from $100/mo [S1][S20] |
| Fly MPG | — (paid from Fly's $5 credit) [S12] | Developer $4/mo (shared-1x, 256 MB, 5 GB max). Basic $38/mo [S13] | **`yyz`** [S14] | `ams`, `fra` [S14] | "Backups included"; retention **UNVERIFIED** [S13] |
| Laravel Serverless Postgres (Neon-powered) | — (Cloud plan required) | Usage-based [S8] | **None** [S10] | Frankfurt; London [S10] | PITR 0–30 days, configurable [S10] |
| Render Postgres | 1 GB, expires after 30 days, no backups [S43] | $6/mo (256 MB) [S44] | None [S45] | Frankfurt [S45] | 3 d (Hobby) / 7 d (Pro+) PITR [S46] |

---

## C. Transactional email (password reset)

| Provider | Free quota | Entry paid plan | Overage | Region notes |
|---|---|---|---|---|
| Resend | 3,000/mo, **100/day**, 3 domains, 30-day retention [S35] | Pro $20/mo for 50,000 [S35] | $0.90 per 1,000 [S35] | Sends from us-east-1, **eu-west-1 (Ireland)**, sa-east-1, ap-northeast-1 [S59] |
| Postmark | 100/mo (developer plan, doesn't expire) [S60] | Basic $15/mo for 10,000 [S60] | $1.80 per 1,000 [S60] | Not checked |
| Brevo | **300/day** once the account is approved for sending [S61] | Starter $9/mo (USD), €7 (EUR) [S61] | Not checked | EU-based; data location **UNVERIFIED** |
| Amazon SES | No permanent free quota. New AWS customers get up to $200 of Free Tier credits [S62] | Pay-as-you-go $0.10 per 1,000 emails; attachments $0.12/GB [S62] | Same | Region list not checked (**UNVERIFIED**) |

**Choice for beta.** Resend Free in eu-west-1 is enough: password-reset volume for a handful of users is tiny. Brevo's 300/day is a fallback with a higher daily cap. SES is cheapest at scale but has more setup (sandbox exit, DNS).

---

## D. Backups

| Option | Free / cheapest tier | Point-in-time recovery | Retention | Gap to cover |
|---|---|---|---|---|
| Fly volumes (self-run Postgres) | Daily snapshots on by default; first 10 GB free, then $0.08/GB-mo [S12] | No | 5 days by default, configurable [S12] | Crash-consistent snapshots only. Add `pg_dump`. |
| Fly Managed Postgres | Included on all plans [S13] | **UNVERIFIED** | **UNVERIFIED** | Add nightly `pg_dump` to object storage. |
| Supabase Free | None; Supabase advises regular `db dump` exports [S20] | No | — | Must self-export. |
| Supabase Pro ($25) | Daily [S1] | Add-on $100/mo per 7 days, ~2 min RPO [S20] | 7 days [S1] | — |
| Neon Free / Launch | History-based restore [S6] | Yes (history window) | 6 h (Free); up to 7 d (Launch) [S6] | Free window too short for production. |
| Laravel Serverless Postgres | Billed as storage [S10] | Yes | 0–30 days; presets Dev 1 d, Prod 7 d [S10] | — |
| Laravel MySQL (Cloud) | Daily backups, billed continuously [S8] | Not checked | Not checked | — |
| Laravel Forge | Database backups on **Business ($39/mo) only** [S11] | No | — | Self-script on lower plans. |
| Render Postgres | None on free [S46] | Yes | 3 d (Hobby) / 7 d (Pro+); logical exports kept 7 d [S46] | — |
| Railway volumes | Plans not stated [S42] | No | Daily 6 d / weekly 27 d / monthly 89 d [S42] | — |
| Hetzner Cloud | Backup add-on, 7 slots [S48] | No | 7 backups [S48] | Price **UNVERIFIED**. |
| OVHcloud VPS | Daily backup included [S49] | No | 7-day rolling [S49] | — |

**Baseline whichever host wins.** Keep the provider's backups. Also run a nightly logical dump (`pg_dump`) to object storage in the same jurisdiction, and test a restore before the beta opens. Account deletion must also take effect in backups once they expire under the retention policy; document that retention in the privacy notice.

---

## Sources

All accessed 2026-12-04.

- [S1] Supabase pricing — https://supabase.com/pricing
- [S2] Laravel 13.x release notes and support policy — https://laravel.com/docs/13.x/releases
- [S3] Laravel starter kits (13.x) — https://laravel.com/docs/starter-kits
- [S4] Laravel Socialite (13.x) — https://laravel.com/docs/socialite
- [S5] Laravel queues (13.x) — https://laravel.com/docs/13.x/queues
- [S6] Neon pricing — https://neon.com/pricing
- [S7] Laravel Cloud pricing — https://laravel.com/cloud/pricing
- [S8] Laravel Cloud plans and pricing docs — https://laravel.com/cloud/docs/pricing
- [S9] Laravel Cloud managed queues — https://laravel.com/cloud/docs/queues.md
- [S10] Laravel Cloud Serverless Postgres — https://laravel.com/cloud/docs/resources/databases/postgres.md
- [S11] Laravel Forge pricing — https://laravel.com/forge/pricing
- [S12] Fly.io pricing — https://docs.fly.io/about/pricing
- [S13] Fly.io Managed Postgres — https://docs.fly.io/mpg/
- [S14] Fly.io regions — https://docs.fly.io/reference/regions/
- [S15] Fly.io MPG extensions — https://docs.fly.io/mpg/extensions
- [S16] Railway pricing — https://railway.com/pricing
- [S17] Railway regions — https://docs.railway.com/reference/regions
- [S18] Supabase Edge Function limits — https://supabase.com/docs/guides/functions/limits
- [S19] Supabase Queues — https://supabase.com/docs/guides/queues
- [S20] Supabase backups — https://supabase.com/docs/guides/platform/backups
- [S21] Supabase Auth custom SMTP — https://supabase.com/docs/guides/auth/auth-smtp
- [S22] Supabase Login with Google — https://supabase.com/docs/guides/auth/social-login/auth-google
- [S23] Better Auth email & password — https://www.better-auth.com/docs/authentication/email-password
- [S24] Better Auth Google — https://www.better-auth.com/docs/authentication/google
- [S25] Lucia — https://lucia-auth.com/
- [S26] Auth.js getting started — https://authjs.dev/getting-started
- [S27] pg-boss repository — https://github.com/timgit/pg-boss
- [S28] Graphile Worker — https://worker.graphile.org/
- [S29] Supabase Row Level Security — https://supabase.com/docs/guides/database/postgres/row-level-security
- [S30] PostgreSQL row security policies — https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- [S31] PostgreSQL text search dictionaries — https://www.postgresql.org/docs/current/textsearch-dictionaries.html
- [S32] PostgreSQL unaccent — https://www.postgresql.org/docs/current/unaccent.html
- [S33] PostgreSQL text search tables and indexes — https://www.postgresql.org/docs/current/textsearch-tables.html
- [S35] Resend pricing — https://resend.com/pricing
- [S36] Hono docs — https://hono.dev/docs/
- [S37] Cloudflare D1 SQL statements — https://developers.cloudflare.com/d1/sql-api/sql-statements/
- [S38] SQLite FTS5 — https://www.sqlite.org/fts5.html
- [S39] Cloudflare D1 pricing — https://developers.cloudflare.com/d1/platform/pricing/
- [S40] Cloudflare D1 data location — https://developers.cloudflare.com/d1/configuration/data-location/
- [S41] Cloudflare Queues pricing — https://developers.cloudflare.com/queues/platform/pricing/
- [S42] Railway backups — https://docs.railway.com/reference/backups
- [S43] Render free instances — https://render.com/docs/free
- [S44] Render pricing — https://render.com/pricing
- [S45] Render regions — https://render.com/docs/regions
- [S46] Render Postgres backups — https://render.com/docs/postgresql-backups
- [S47] Hetzner Cloud — https://www.hetzner.com/cloud/
- [S48] Hetzner backups and snapshots — https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/
- [S49] OVHcloud VPS (Canada storefront) — https://www.ovhcloud.com/en-ca/vps/
- [S50] OVHcloud Public Cloud region availability — https://www.ovhcloud.com/en-ca/public-cloud/regions-availability/
- [S51] Supabase upgrading / paused projects — https://supabase.com/docs/guides/platform/upgrading
- [S52] Supabase regions — https://supabase.com/docs/guides/platform/regions
- [S53] Supabase Cron — https://supabase.com/docs/guides/cron
- [S54] Supabase Edge Functions background tasks — https://supabase.com/docs/guides/functions/background-tasks
- [S55] Turso pricing — https://turso.tech/pricing
- [S56] Neon supported extensions — https://neon.com/docs/extensions/pg-extensions
- [S57] Supabase extensions overview — https://supabase.com/docs/guides/database/extensions
- [S58] Neon regions — https://neon.com/docs/introduction/regions
- [S59] Resend regions — https://resend.com/docs/dashboard/domains/regions
- [S60] Postmark pricing — https://postmarkapp.com/pricing
- [S61] Brevo pricing (figures read from the page's served HTML) — https://www.brevo.com/pricing/
- [S62] Amazon SES pricing — https://aws.amazon.com/ses/pricing/

### Not reachable or not confirmed

- Brevo: pricing, transactional-email and help-centre pages rendered no readable text through the fetch tool, or returned 403. The 300/day and Starter prices were read from the pricing page's raw HTML.
- Fly MPG backups page returned 404. Retention and PITR are UNVERIFIED.
- Hetzner backup price, OVH VPS Canadian locations, Supabase `unaccent` availability, Railway backup plan eligibility, Turso FTS/regions, SES regions and the pg-boss latest version are all UNVERIFIED.
