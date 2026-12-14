# M3: closeness thresholds for search by meaning and Related Discoveries

Measured on 2026-12-14 with `scripts/embedding-eval.ts` and the real model (multilingual-e5-small, 8-bit), as M3 ticket 01 asks. The script holds the evaluation set:

- 12 topics, each with two Discoveries worded differently (11 topics have one French and one English Discovery; one topic has two English ones);
- 6 Discoveries on their own;
- one short question per topic, in French or English.

## Scores (cosine similarity)

| Pairs | n | min | p10 | median | p90 | max |
|---|---|---|---|---|---|---|
| Two Discoveries, same topic | 12 | 0.869 | 0.873 | 0.901 | 0.923 | 0.931 |
| Two Discoveries, other topics | 423 | 0.728 | 0.777 | 0.819 | 0.874 | 0.920 |
| A question and a Discovery of its topic | 24 | 0.778 | 0.788 | 0.829 | 0.869 | 0.891 |
| A question and a Discovery of another topic | 336 | 0.695 | 0.741 | 0.779 | 0.822 | 0.848 |

This model gives even unrelated texts fairly high scores. The spec's starting values (0.80 for search, 0.83 for related) were too low: at 0.83, 39% of unrelated Discovery pairs would count as related.

## Share kept at each threshold

| Threshold | Same-topic pairs | Other-topic pairs | Question, own topic | Question, other topics |
|---|---|---|---|---|
| 0.80 | 100% | 69% | 83% | 29% |
| 0.81 | 100% | 58% | 75% | 19% |
| 0.82 | 100% | 49% | 63% | 11% |
| 0.83 | 100% | 39% | 46% | 5% |
| 0.84 | 100% | 31% | 33% | 3% |
| 0.85 | 100% | 24% | 25% | 0% |
| 0.86 | 100% | 19% | 13% | 0% |
| 0.87 | 92% | 13% | 8% | 0% |
| 0.88 | 67% | 8% | 4% | 0% |

## Chosen

- **Related Discoveries: 0.86.** The highest value that keeps every same-topic pair. Only the 5 closest are shown, best first, so unrelated Discoveries above 0.86 appear only when fewer than five closer ones exist.
- **Search: 0.81.** It keeps 75% of a question's own topic and 19% of the others. Meaning matches are capped at 50 and merged by rank with word matches, so the weaker ones sink to the bottom.

Both are in `SIMILARITY_THRESHOLDS` (`src/lib/server/retrieval/embedder.ts`).

## Limits

The set is small and written for the purpose; real libraries are larger and less tidy. Check the thresholds again once beta testers have a few hundred Discoveries each, for example by looking at which Related Discoveries they open.
