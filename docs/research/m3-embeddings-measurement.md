# M3: measuring the embedding model (P53, P54)

Measured on 2026-12-12 on the developer's Windows PC (Node 22.20), before the M3 spec, as P53 requires. Throwaway scripts; nothing here is in the app.

## multilingual-e5-small, 8-bit (q8), in Node with Transformers.js 4.3.2

| Measure | Result |
|---|---|
| Model files (one-time download) | 130 MB |
| Load time, files cached | about 1 s |
| Process memory (RSS) at peak, the model alone | about 500 MB |
| Embedding 6 short texts in one call | about 50 ms |
| Embedding one text of about 1,800 characters | about 120 ms |
| Vector size | 384 numbers |

The first run took about 8 minutes, almost all of it downloading the model from Hugging Face.

**French and English.** The question "comment mieux dormir ?" ranked the French and English magnesium-and-sleep notes first (0.858 and 0.840), ahead of unrelated notes (0.73–0.82). Matching across the two languages works.

**Not measured:** speed on a shared Fly CPU, which is slower than this PC. Embedding runs in the background, so a few hundred milliseconds per Discovery is acceptable.

## Consequences

- **The worker needs 1 GB of memory** instead of 512 MB: the model alone uses about 500 MB. At Fly's current rates (USD 6 per GB per month of extra memory), that adds about USD 3 per month.
- **A search query must be embedded when the user searches**, in whichever process handles the search. That is a decision for M3 round 2.

## pgvector in PGlite

- `@electric-sql/pglite-pgvector` 0.1.3 loads pgvector **0.8.7** into PGlite. Cosine distance and an HNSW index work.
- The package expects PGlite **0.6.3**; the app is on 0.6.1, so it needs a patch upgrade.
- Fly's Managed Postgres documentation lists pgvector as supported. It still needs a check on the live cluster at the first deploy.

## Sources

- [Xenova/multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small)
- [PGlite extensions](https://pglite.dev/extensions/)
- [Fly.io Managed Postgres](https://fly.io/docs/mpg) and [FAQ](https://fly.io/mpg.md)
- [Fly.io 2026 pricing update](https://fly.io/pricing-update/)
