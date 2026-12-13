# 02: Search by meaning

Status: ready-for-agent
Blocked by: 01

Spec: [M3 spec](../spec.md) stories 1–6; "Ports" (web adapter), "Search by meaning"; P55, P56, P58; spec decisions 2, 4; [UX spec](../../../UX_SPEC.md) §8.1.

## What to build

The search box finds Discoveries by meaning as well as by words, in one list, in French and English. The web app gets query embeddings from the worker and falls back to words when it can't.

## Acceptance criteria

- [ ] **Internal embedding endpoint on the worker:** `POST /embed`.
  - It listens on the private network only and needs a shared secret.
  - It accepts at most 16 texts of 2,000 characters per call.
  - Its logs hold counts only.
  - It isn't started when `EMBEDDINGS` is `off`.
- [ ] **Web adapter:** calls the endpoint with a 2-second limit; any error or timeout means words only. With PGlite, the web process uses the in-process model.
- [ ] **Retrieval search:**
  - word matches: the existing word search with filters, best 50;
  - meaning matches: an exact comparison over the user's own embeddings that pass the same filters, best 50 above the search threshold;
  - the two lists merged by reciprocal rank fusion (k = 60);
  - a search with no words works as in M1.
- [ ] **Search page:**
  - a "Close in meaning" label on Discoveries found only by meaning;
  - word highlights unchanged;
  - looks as in M1 when the feature is off.
- [ ] **Settings:** the AI-setting line from UX §8.4, shown only when search by meaning is on.
- [ ] **Tests:**
  - the merge and its order;
  - filters on both lists;
  - the label;
  - fallback on an embedder error and on a timeout;
  - words only when `off`;
  - French and English with the fake embedder;
  - isolation;
  - the endpoint's secret and size limits.
- [ ] **Playwright** (`EMBEDDINGS=fake`): a search finds a Discovery through its Summary's words, and shows the label.
