# 02: Search by meaning

Status: done
Blocked by: 01

Spec: [M3 spec](../spec.md) stories 1–6; "Ports" (web adapter), "Search by meaning"; P55, P56, P58; spec decisions 2, 4; [UX spec](../../../UX_SPEC.md) §8.1.

## What to build

The search box finds Discoveries by meaning as well as by words, in one list, in French and English. The web app gets query embeddings from the worker and falls back to words when it can't.

## Acceptance criteria

- [x] **Internal embedding endpoint on the worker:** `POST /embed`.
  - It listens on the private network only and needs a shared secret.
  - It accepts at most 16 texts of 2,000 characters per call.
  - Its logs hold counts only.
  - It isn't started when `EMBEDDINGS` is `off`.
- [x] **Web adapter:** calls the endpoint with a 2-second limit; any error or timeout means words only. With PGlite, the web process uses the in-process model.
- [x] **Retrieval search:**
  - word matches: the existing word search with filters, best 50;
  - meaning matches: an exact comparison over the user's own embeddings that pass the same filters, best 50 above the search threshold;
  - the two lists merged by reciprocal rank fusion (k = 60);
  - a search with no words works as in M1.
- [x] **Search page:**
  - a "Close in meaning" label on Discoveries found only by meaning;
  - word highlights unchanged;
  - looks as in M1 when the feature is off.
- [x] **Settings:** the AI-setting line from UX §8.4, shown only when search by meaning is on.
- [x] **Tests:**
  - the merge and its order;
  - filters on both lists;
  - the label;
  - fallback on an embedder error and on a timeout;
  - words only when `off`;
  - French and English with the fake embedder;
  - isolation;
  - the endpoint's secret and size limits.
- [x] **Playwright** (`EMBEDDINGS=fake`): a search finds a Discovery through its Summary's words, and shows the label.

## Comments

Implemented on `feat/m3-02-search-by-meaning`.

- **Library** (`library/search.ts`): the row-building moved into `searchRows`, so `searchDiscoveries` behaves as before (its 63 tests pass unchanged). Retrieval gets three new reads:
  - `rankWordMatches`: the best N word matches, by id;
  - `filteredDiscoveryIds`: the ids that pass the filters, or null when no filter is set;
  - `searchResultsFor`: display rows for given ids, in that order, with highlights where the words match.
- **Retrieval `searchLibrary`:**
  - It merges the best **200** word matches with the best 50 meaning matches by reciprocal rank fusion (k = 60), then pages the merged list 30 at a time.
  - `closeInMeaning` marks a Discovery found only by meaning.
  - With no keywords, no embedder, or no embedding within 2 s, it is the M1 word search.
  - Meaning matches use `closestDiscoveries`: an exact cosine comparison over the user's own rows, limited to the filtered ids, at or above `SIMILARITY_THRESHOLDS.search` (0.81).
- **Change from the spec (told to the user):** the spec says the best 50 word matches. With only 50, a broad search would lose word matches that M1 still showed, so the merge takes 200.
- **Query embeddings:**
  - `localQueryEmbedder` (PGlite, tests) and `remoteQueryEmbedder` (real Postgres) both give up after 2 s and return null.
  - The web app uses `http://worker.process.<FLY_APP_NAME>.internal:8081` (Fly's process-group name), unless `EMBEDDINGS_URL` is set.
- **Worker endpoint** (`retrieval/endpoint.ts`): `POST /embed` on `fly-local-6pn:8081` (127.0.0.1 off Fly).
  - The header secret is compared with `timingSafeEqual`.
  - Limits: a 256 KB body, 16 texts of 2,000 characters, and `query` or `passage` only.
  - Logs hold counts and times only.
  - It starts only when the worker has an embedder and `EMBEDDINGS_SECRET` is set; otherwise `retrieval.embeddings_secret_missing` is logged and search uses words.
- **Settings:** the AI setting's hint adds the line from UX §8.4 when search by meaning is on.
- **Docs:** the RUNBOOK covers setting the secret, the first-deploy check of the worker address, and the new log events. `.env.example` has `EMBEDDINGS_SECRET` and `EMBEDDINGS_URL` commented out, because an empty secret would fail validation.
- **Tests:** `retrieval/search.test.ts` (8) covers the merge and label, filters, the fallbacks (off, a failing embedder, a slow one), French without accents, search without keywords, isolation, and the endpoint (secret, path, limits, the remote embedder).
- **E2E:** `e2e/search-by-meaning.spec.ts` (slot 18). With the stand-in embedder, a query with one extra word finds the Discovery by meaning only.
