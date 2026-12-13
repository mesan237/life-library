# 01: Discovery embeddings

Status: ready-for-agent
Blocked by: none

Spec: [M3 spec](../spec.md) stories 20–22; "Ports" (Embedder), "Embeddings", "Operations"; P53, P54, P56, P57, P62; spec decisions 1, 5, 8; [research note](../../../research/m3-embeddings-measurement.md).

## What to build

Every Discovery gets an embedding, computed in the worker by multilingual-e5-small and stored in Postgres with pgvector. The operator can turn the whole feature off. Nothing is visible to users yet; tickets 02–04 use the embeddings.

## Acceptance criteria

- [ ] **pgvector:**
  - a migration creates the `vector` extension;
  - PGlite moves to 0.6.3 with `@electric-sql/pglite-pgvector`, for tests and local development.
- [ ] **`discovery_embedding` table:**
  - one row per Discovery, with an ownership pair, deleted with the Discovery;
  - `vector(384)`, the text hash, the model name, and the time it was updated.
- [ ] **A new Retrieval module** with the **Embedder** port: `embed(texts, "passage" | "query")`.
  - **Worker adapter:** Transformers.js, 8-bit model, loaded once.
  - **Fake:** hashed word counts, deterministic.
  - **Setting:** `EMBEDDINGS` is `off` (the default), `on` or `fake`.
- [ ] **When embeddings are made:**
  - a job is queued on Discovery creation, a text edit and a saved Summary, at the processing priority;
  - the input is `passage: ` + text + Summary, cut at 512 tokens;
  - a job recomputes only when the text hash changed.
- [ ] **Backfill:** the sweep embeds up to 50 Discoveries with a missing or stale embedding per run, oldest first.
- [ ] **When embeddings aren't made:** never with `EMBEDDINGS=off`. They are still made with AI off and with the quota used. They stop for an account scheduled for deletion.
- [ ] **Model files:**
  - a build step downloads the files at a pinned revision, checks them against recorded SHA-256 hashes, and copies them into the image;
  - the app never downloads them at start-up;
  - `.gitignore` excludes the local copy.
- [ ] **Hosting configuration:**
  - `fly.toml` gives the worker 1 GB in a separate `[[vm]]` block; the web app stays at 512 MB;
  - `.env.example` and the RUNBOOK cover `EMBEDDINGS`, turning it on and off, the first-deploy check of pgvector on the cluster, and the log events.
- [ ] **Thresholds:** a script (not in CI) embeds an evaluation set of about 30 French and English Discoveries with the real model and reports the similarity of related and unrelated pairs. The chosen thresholds are recorded in `docs/research/`; they start at 0.80 for search and 0.83 for related.
- [ ] **Export and purge:** the purge guard test lists the table. The export leaves embeddings out (spec decision 7).
- [ ] **Tests:**
  - the job triggers (creation, edit, Summary);
  - nothing is recomputed when the text is unchanged;
  - sweep batches;
  - `off`, AI off and deletion scheduled;
  - the fake embedder: same input gives the same vector, and shared words give closer vectors;
  - isolation.
