# 03: Related Discoveries

Status: done
Blocked by: 01

Spec: [M3 spec](../spec.md) stories 7–9; "Related Discoveries"; P59; [UX spec](../../../UX_SPEC.md) §8.3.

## What to build

Each Discovery shows up to five of the user's Discoveries closest to it in meaning.

## Acceptance criteria

- [x] **Retrieval `relatedDiscoveries`:**
  - up to 5 of the user's other Discoveries, closest first, above the related threshold, compared exactly;
  - never the Discovery itself, never another user's;
  - no AI provider call.
- [x] **Discovery screen:**
  - a "Related Discoveries" section after Claims, in the Library row layout;
  - hidden when the feature is off, when the Discovery has no embedding yet, or when none is close enough.
- [x] **After a text edit**, the list follows the new embedding once it is computed.
- [x] **Tests:**
  - the limit of 5;
  - the threshold;
  - excluding the Discovery itself;
  - no embedding yet;
  - `off`;
  - isolation.
- [x] **Playwright** (`EMBEDDINGS=fake`): two Discoveries that share words list each other.

## Comments

Implemented on `feat/m3-03-related-discoveries`.

- **`relatedDiscoveries`** (`retrieval/related.ts`) reads the Discovery's stored embedding for that user only, so another user's Discovery gives nothing.
  - It calls `closestDiscoveries` from ticket 02 with `except` (never the Discovery itself), a limit of 5, and `SIMILARITY_THRESHOLDS.related` (0.86).
  - It returns Library's display rows (`searchResultsFor` with no keywords).
  - No AI provider call.
- **Discovery page:** a "Related Discoveries" section between Claims and Practices, in the Library row layout (text clamped to two lines, Category, Source, date).
  - It is loaded only when search by meaning is on.
  - It is hidden when there's nothing to show, including when the Discovery has no embedding yet.
  - It follows a new embedding at the next page load.
- **Tests:** `retrieval/related.test.ts` (5):
  - best first, above the threshold, never itself;
  - at most 5;
  - no embedding yet;
  - following a new embedding;
  - isolation.
- **E2E:** `e2e/related-discoveries.spec.ts` (slot 19). Two Discoveries that differ by one word list each other; an unrelated one doesn't appear.
