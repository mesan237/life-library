# 01: Discovery embeddings

Status: done
Blocked by: none

Spec: [M3 spec](../spec.md) stories 20–22; "Ports" (Embedder), "Embeddings", "Operations"; P53, P54, P56, P57, P62; spec decisions 1, 5, 8; [research note](../../../research/m3-embeddings-measurement.md).

## What to build

Every Discovery gets an embedding, computed in the worker by multilingual-e5-small and stored in Postgres with pgvector. The operator can turn the whole feature off. Nothing is visible to users yet; tickets 02–04 use the embeddings.

## Acceptance criteria

- [x] **pgvector:**
  - a migration creates the `vector` extension;
  - PGlite moves to 0.6.3 with `@electric-sql/pglite-pgvector`, for tests and local development.
- [x] **`discovery_embedding` table:**
  - one row per Discovery, with an ownership pair, deleted with the Discovery;
  - `vector(384)`, the text hash, the model name, and the time it was updated.
- [x] **A new Retrieval module** with the **Embedder** port: `embed(texts, "passage" | "query")`.
  - **Worker adapter:** Transformers.js, 8-bit model, loaded once.
  - **Fake:** hashed word counts, deterministic.
  - **Setting:** `EMBEDDINGS` is `off` (the default), `on` or `fake`.
- [x] **When embeddings are made:**
  - a job is queued on Discovery creation, a text edit and a saved Summary, at the processing priority;
  - the input is `passage: ` + text + Summary, cut at 512 tokens;
  - a job recomputes only when the text hash changed.
- [x] **Backfill:** the sweep embeds up to 50 Discoveries with a missing or stale embedding per run, oldest first.
- [x] **When embeddings aren't made:** never with `EMBEDDINGS=off`. They are still made with AI off and with the quota used. They stop for an account scheduled for deletion.
- [x] **Model files:**
  - a build step downloads the files at a pinned revision, checks them against recorded SHA-256 hashes, and copies them into the image;
  - the app never downloads them at start-up;
  - `.gitignore` excludes the local copy.
- [x] **Hosting configuration:**
  - `fly.toml` gives the worker 1 GB in a separate `[[vm]]` block; the web app stays at 512 MB;
  - `.env.example` and the RUNBOOK cover `EMBEDDINGS`, turning it on and off, the first-deploy check of pgvector on the cluster, and the log events.
- [x] **Thresholds:** a script (not in CI) embeds an evaluation set of about 30 French and English Discoveries with the real model and reports the similarity of related and unrelated pairs. The chosen thresholds are recorded in `docs/research/`; they start at 0.80 for search and 0.83 for related.
- [x] **Export and purge:** the purge guard test lists the table. The export leaves embeddings out (spec decision 7).
- [x] **Tests:**
  - the job triggers (creation, edit, Summary);
  - nothing is recomputed when the text is unchanged;
  - sweep batches;
  - `off`, AI off and deletion scheduled;
  - the fake embedder: same input gives the same vector, and shared words give closer vectors;
  - isolation.

## Comments

Implemented on `feat/m3-01-discovery-embeddings`.

- **pgvector:**
  - Migration `0023_discovery_embeddings` creates the extension and the table.
  - PGlite is now 0.6.3, with `@electric-sql/pglite-pgvector` 0.1.3 as a dev dependency, loaded in `test-db.ts` and `db/index.ts`.
  - Both are left out of the server bundle (`vite.config.ts`), because they load their files from `node_modules`. Bundling them broke the e2e server ("Extension bundle not found").
- **Module boundary:** Retrieval reads Discoveries only through Library's new `embeddingInputs`: the owner, the text (AI text, or else the Capture's text) and the Summary, by id or a page at a time in id order. It never reads Library's tables.
- **Sweep** (`sweepEmbeddings`): walks the library 500 Discoveries at a time from a saved position (table `embedding_sweep`, migration `0024`, no user data). It compares a SHA-256 of `embeddingText` and the model name with the stored ones, and embeds up to 50 per run. After the last page it starts again. This also recovers a lost job.
- **Triggers:** `queueDiscovery` (every new Discovery, typed or extracted) and a completed Summary step queue a job of kind `embedding`, only when `ProcessingDependencies.embeddings` is set. Discovery text has no edit operation in the app yet, so there is no edit trigger; the sweep would catch one.
- **Embedder:**
  - `createLocalEmbedder` loads Transformers.js from local files only (`allowRemoteModels = false`). The tokenizer cuts inputs at 512 tokens.
  - `createWordEmbedder` is the stand-in (hashed words, accents removed), also used by the e2e server (`EMBEDDINGS=fake`).
- **Saving:** only a foreign-key violation (the Discovery deleted meanwhile) is ignored; any other database error is raised.
- **Model files:**
  - `scripts/fetch-model.mjs` (`npm run model:fetch`) downloads revision `761b726d…` and checks four files (about 135 MB) against recorded SHA-256 hashes.
  - The Dockerfile runs it in the build stage and copies `models/` into the image. It also removes the runtime's macOS and Windows binaries.
  - `.gitignore` and `.dockerignore` exclude `models/`.
  - Checked: the pinned URLs serve the measured files, and the app's embedder loads them with downloads off.
- **Change from the ticket's wording (told to the user):**
  - `fly.toml` gives the worker its own `[[vm]]` block, but keeps it at 512 MB and `EMBEDDINGS = "off"`.
  - The RUNBOOK says to set `"1gb"` together with `EMBEDDINGS = "on"`.
  - A permanent 1 GB worker would add the cost even with the feature off, against P56.
- **Thresholds:** `scripts/embedding-eval.ts` with 30 French and English Discoveries and 12 questions, run with the real model ([research/m3-thresholds.md](../../../research/m3-thresholds.md)).
  - The spec's starting values were too low for this model.
  - Chosen: **0.81** for search and **0.86** for related (`SIMILARITY_THRESHOLDS`).
- **Export:** embeddings are listed in `EXPORT_EXCLUDED_TABLES`. The purge guard lists the table, and `seedLibrary` adds an embedding.
- **Tests:** `retrieval/embeddings.test.ts` (7) and a Summary-trigger test in `processing.test.ts`.
