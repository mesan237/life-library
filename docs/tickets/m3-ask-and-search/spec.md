# M3: Ask and search

Status: approved by the operator on 2026-12-13

Vocabulary follows [GLOSSARY.md](../../../GLOSSARY.md). Product decisions are in [PRODUCT.md](../../PRODUCT.md); M3's are P51–P63. ADRs are in [docs/adr/](../../adr/). This spec does not override any of them; the decisions it adds are listed under *Further Notes* for confirmation. Screens and wording are in [UX_SPEC.md](../../UX_SPEC.md) §8, and the new AI task in [AI_SPEC.md](../../AI_SPEC.md) §3.10. The embedding measurement is in [research/m3-embeddings-measurement.md](../../research/m3-embeddings-measurement.md).

## Problem Statement

After a few months, a library holds hundreds of Discoveries, in French and English, captured from many places. Word search finds a Discovery only when the person remembers its words: a note about magnesium and rest doesn't come up for "sleep better", and a French note doesn't come up for an English search. The person also can't easily see what else they kept on the same idea, or ask what their own library says about a question without rereading it.

## Solution

M3 gives every Discovery an embedding (a list of numbers that captures its meaning), computed by a small open model on the app's own server, so no new company sees the text (P53). With it, a user can:

- **Search by meaning** in the same search box as word search, across French and English (P58).
- **See Related Discoveries**, up to five, on each Discovery (P59).
- **Ask My Library** a question and get an Answer written only from their own Discoveries, citing the ones it used (P52, P61).

Search by meaning and Related Discoveries work with AI off, because nothing leaves the server (P55). The operator can switch search by meaning off on the server to keep hosting at its M1–M2 cost; the app then searches by words only (P56).

## User Stories

### Search by meaning

1. As a user, I want a search to find Discoveries about the same idea even when they use other words, so that I find what I kept without remembering its exact wording.
2. As a user, I want a search in French to find English Discoveries on the same idea, and the other way round, so that the language I captured in doesn't hide anything.
3. As a user, I want one search box, with word matches and meaning matches in one list, so that I don't have to choose a mode.
4. As a user, I want my filters (Category, Tag, Source, Verdict, review status) to apply to meaning matches too, so that filtering still works.
5. As a user, I want word matches still highlighted, and meaning matches marked as such, so that I understand why a Discovery came up.
6. As a user with AI off, I want search by meaning to keep working, so that turning AI off costs me as little as possible.

### Related Discoveries

7. As a user, I want to see, on a Discovery, up to five of my Discoveries closest in meaning, so that I can connect what I learned.
8. As a user, I want nothing shown when no Discovery is close enough, so that the list is never padded with unrelated ones.
9. As a user, I want Related Discoveries to update when I edit a Discovery's text, so that they follow what it says.

### Ask My Library

10. As a user, I want to ask a question in plain words and get an Answer written from my own Discoveries, so that I can use what I kept without rereading it all.
11. As a user, I want the Answer to cite the Discoveries it used, with their Claims' Verdicts, so that I can check it.
12. As a user, I want to be told when my library doesn't cover the question, so that I'm never given an invented answer.
13. As a user, I want the Answer in the language I asked in, so that French and English both work.
14. As a user, I want the Answer never to give a dose, and to name High-risk Claims as such, so that it can't push me into something unsafe.
15. As a user, I want my last 20 questions and Answers kept, so that I can reread them without spending my AI budget again.
16. As a user, I want to delete a question and its Answer, or all of them, so that I control what is kept.
17. As a user with AI off, or with this month's AI budget used, I want Ask My Library to say why it isn't available, so that I know what to do.

### Data ownership

18. As a user, I want my questions and Answers in my export, so that I own my history.
19. As a user, I want everything purged with my account, embeddings included, so that nothing remains.

### Operator

20. As the operator, I want to switch search by meaning off with one server setting, so that I can run the beta at its current cost and turn it on later.
21. As the operator, I want Discoveries that existed before M3 embedded in the background after the deploy, with nothing for users to do, so that search by meaning covers the whole library.
22. As the operator, I want the model files built into the app at a fixed version, so that the app never depends on Hugging Face when it starts.

## Implementation Decisions

### Modules

A new **Retrieval** module owns Discovery embeddings, search by meaning, Related Discoveries and Ask My Library (questions and Answers). It reads Discoveries, Claims and Verdicts only through Library's and Evaluation's public operations (ARCHITECTURE, principle 1).

- **Library** keeps word search (`searchDiscoveries`) and its filters. It gains a hook when a Discovery's text changes (as for creation), so Retrieval can recompute the embedding.
- **Processing** tells Retrieval when a Summary is saved. The worker runs the embedding jobs and the Ask My Library jobs, through pg-boss as in M1–M2, at the processing priority (5) for embeddings and the urgent priority (10) for questions, since someone is waiting.
- **Account**: export and purge cover the new tables.

Every operation takes the acting user and scopes all access to that user, as in M1.

### Ports to the outside world (seam 2)

New: **Embedder**. `embed(texts, kind)` returns one vector of 384 numbers per text; `kind` is `passage` (a Discovery) or `query` (a search or a question), because the model expects the prefixes `passage: ` and `query: `. Vectors are normalised, so closeness is the cosine similarity.

- **Worker adapter:** Transformers.js with multilingual-e5-small (8-bit), loaded once when the worker starts, from model files built into the image (P62).
- **Web adapter:** asks the worker over Fly's private network (P56): `POST /embed` on the worker's internal address, with a shared secret header. It waits at most 2 seconds; on a timeout or an error the caller falls back to words only. With PGlite (local development), the web process runs the worker, so it calls the model directly.
- **Fake (tests and Playwright):** deterministic vectors built from the words of the text (hashed word counts), so texts that share words are close and others aren't. Selected with `EMBEDDINGS=fake`.

The setting `EMBEDDINGS` is `off` (default), `on` or `fake`. When it is `off`, nothing is embedded, the internal endpoint is not started, and the features fall back as P56 says.

### Embeddings

- One per Discovery (P57): `passage: ` + the Discovery's text + its Summary (when there is one), cut at the model's 512-token limit by the tokenizer.
- Stored with the hash of the text it was computed from and the model's name, so a changed text or a new model shows which embeddings are stale.
- **When:** a job is queued when a Discovery is created, when its text is edited, and when its Summary is saved. The sweep (every two minutes) also embeds up to 50 Discoveries with no embedding or a stale one, oldest first, which is how the library from before M3 gets embedded (P62). No status is shown to the user.
- Embedding runs with AI off and with the quota used up: it involves no AI provider (P55). It stops for an account scheduled for deletion, as M1 steps do.

### Search by meaning

For a search with words (P58):

1. **Word matches:** the existing word search with the filters, best 50 by text rank.
2. **Meaning matches:** the query's embedding compared with the user's Discoveries that pass the same filters, best 50 with a cosine similarity of at least the search threshold.
3. **One list:** the two ranked lists merged by reciprocal rank fusion (each Discovery scores the sum of 1/(60 + its rank) in each list), best first. A Discovery found only by meaning is marked "Close in meaning"; word matches keep their highlights.

A search with filters and no words works as in M1. When search by meaning is off, or the query's embedding doesn't come back within 2 seconds, step 2 is skipped and nothing is marked.

**No approximate index in M3.** Each search compares the query with the user's own embeddings exactly (a scan of their rows, found by user id). A library of a few thousand Discoveries takes milliseconds; an approximate index (HNSW) is added only when libraries grow past that, because a shared index searched with a per-user filter can miss results.

### Related Discoveries

On a Discovery with an embedding: the user's 5 other Discoveries closest to it with a cosine similarity of at least the related threshold (P59). No AI provider call. The section is hidden when search by meaning is off, when the Discovery has no embedding yet, or when none is close enough.

**Thresholds** start at 0.80 for search and 0.83 for related (from the measurement, where unrelated notes scored 0.73–0.82 and related ones 0.84–0.86). Ticket 01 tunes them on a fixed evaluation set of about 30 French and English Discoveries, kept in `docs/research/`, and the chosen values are recorded there.

### Ask My Library

- **Asking:** a question of 1 to 500 characters (P61) is stored as `pending` and a job is queued. The page shows "Reading your library…" and refreshes every 3 s until it ends.
- **Finding the Discoveries:** the 8 best for the question, ranked as a search with no filters (by words and meaning, or by words only when search by meaning is off or slow).
  - When nothing is found, the question ends with the Answer "Nothing in your library matches this question yet." and **no AI call**, so it costs nothing.
- **The AI task** `ask_library` (AI_SPEC §3.10) gets the question and the 8 Discoveries, each with a local id (d1…d8), its text cut to 1,500 characters, its Summary, and its Claims with their Risk level and latest Verdict. High-risk Claims are sent, marked as High, so the Answer can name them as such (P52). It returns the Answer text with markers such as `[d2]`, the ids it cited, and whether the library covers the question.
- **Checks** (any failure: `invalid_output`, not retried): every cited id and every marker was sent; an Answer that says the library covers the question cites at least one Discovery; every dose in the Answer appears in a Discovery sent (the `assess_claim` rule).
- **Step rules as in M1:** skipped with `ai_off` or `quota_reached`; pending while the global cap is reached; transient errors retried; the quota counts each call.
- **Kept:** the last 20 questions per user (P61); asking a 21st deletes the oldest. A question and its Answer can be deleted, one at a time or all together. Cited Discoveries that were deleted since show as "A deleted Discovery".
- **Unavailable** with AI off or the quota used: the box is replaced by the reason (UX_SPEC §8.2).

### Data shape (indicative)

- **discovery_embedding** (discovery, embedding `vector(384)`, text hash, model, updated at): one per Discovery, ownership pair with the Discovery, deleted with it.
- **library_question** (question, status, reason, retries, next attempt, Answer text, cited Discovery ids as JSON, covered, prompt version, created at, updated at).
- The `vector` extension (pgvector) is created by a migration. PGlite moves to 0.6.3 with `@electric-sql/pglite-pgvector` (P54; research note).

### Privacy and security

- **Third parties:** none new (P63). The question and the Discoveries sent go to the AI provider already disclosed, only when AI is on.
- **The internal embedding endpoint** listens only on the private network, needs the shared secret, accepts at most 16 texts of 2,000 characters per call, and logs counts only.
- **Logs:** ids, statuses, reasons, counts and durations; never a question, an Answer or a Discovery's text.
- **Export:** questions and Answers are included; embeddings are not (they are derived from text already in the export and can be recomputed).
- **Purge:** both tables are covered; the guard test lists every table with a user id.

### Operations

- **Memory:** with `EMBEDDINGS=on`, the worker Machine moves to 1 GB (`fly.toml` sets the size per process group); the web Machine stays at 512 MB (P56).
- **Model files:** a build step downloads multilingual-e5-small at a pinned revision, checks the files against recorded SHA-256 hashes, and copies them into the image. The app never downloads them at start-up.
- **RUNBOOK:** turning search by meaning on and off, the shared secret, the first-deploy checks (pgvector on the Managed Postgres cluster, the worker's internal address), and the new log events.

### Performance

The Search and Discovery pages stay within the P14 budget: server-rendered, with the CI bundle check covering them. The Ask box is a plain form post that works before the JavaScript loads; the refresh while it runs is the same light polling as M1 processing.

## Testing Decisions

Tests check behaviour through public operations, as in M1 and M2.

**Seam 1 + 2 (most tests):**

- **Embeddings.** Queued on creation, text edit and Summary; recomputed only when the text hash changes; the sweep embeds missing and stale ones in batches; nothing when `EMBEDDINGS=off`; works with AI off.
- **Search.** The merge of word and meaning matches; filters applied to both; "Close in meaning" marking; fallback to words when the Embedder fails or times out; French and English with the fake Embedder.
- **Related.** At most 5, above the threshold, never the Discovery itself, never another user's.
- **Ask My Library.** Nothing found ends without an AI call; the 8 Discoveries and local ids sent; each check of §3.10 (an id not sent, a marker not cited, covered without a citation, an invented dose); AI off and quota used; retries; the 20-question limit; deletion; a cited Discovery deleted later.
- **Isolation.** User B never sees user A's Discoveries in search, related or Answers, and can't read or delete A's questions.
- **Account.** Export includes questions; purge leaves nothing.

**Seam 3 (Playwright),** with `EMBEDDINGS=fake` and the development model: search finds a Discovery by a word it doesn't contain but shares in meaning with the fake (through shared words in its Summary); Related Discoveries on a Discovery; ask a question and read the Answer with its citations; the AI-off reason.

**Evaluation set (not in CI):** the thresholds (ticket 01) and the `ask_library` prompt are checked by hand against the real model and the real Embedder, as for AI_SPEC §6, with the results kept in `docs/research/`.

**Gates:** typecheck, lint, unit and integration tests, build, the bundle check and the Playwright tests, as in M1–M2.

## Out of Scope

- Insights and advanced research (P51: M4).
- Follow-up questions in a conversation; each question stands alone.
- Answers that use outside knowledge or the web (P52).
- Embedding Notes, Claims on their own, or Sources (P57).
- An approximate vector index (see "Search by meaning").
- Search across users, or any sharing.

## Further Notes

**Decisions this spec adds** (confirmed by the operator on 2026-12-13):

1. **A new Retrieval module** owns embeddings, search by meaning, Related Discoveries and Ask My Library.
2. **Exact comparison over the user's own embeddings**, no approximate index in M3.
3. **Ask My Library runs in the worker** as a job, with the page refreshing every 3 s, like the M2 suggestions.
4. **The web app asks the worker for query embeddings** with a 2-second limit and a shared secret, and falls back to words.
5. **Starting thresholds** of 0.80 (search) and 0.83 (related), tuned in ticket 01 on an evaluation set.
6. **A question with no matching Discovery ends without an AI call** and costs nothing.
7. **Embeddings are not in the export**; questions and Answers are.
8. **Tests and Playwright use a fake Embedder** (`EMBEDDINGS=fake`), so CI never downloads the model.
9. **High-risk Claims are sent to `ask_library`, marked as High**, so the Answer can name them; the dose check still applies.

**Open for Product HQ:** the Ask My Library wording in UX_SPEC §8, with the M1 Risk wording (P12).

**This spec is the M3 PRD.**
