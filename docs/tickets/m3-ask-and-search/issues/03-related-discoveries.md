# 03: Related Discoveries

Status: ready-for-agent
Blocked by: 01

Spec: [M3 spec](../spec.md) stories 7–9; "Related Discoveries"; P59; [UX spec](../../../UX_SPEC.md) §8.3.

## What to build

Each Discovery shows up to five of the user's Discoveries closest to it in meaning.

## Acceptance criteria

- [ ] **Retrieval `relatedDiscoveries`:**
  - up to 5 of the user's other Discoveries, closest first, above the related threshold, compared exactly;
  - never the Discovery itself, never another user's;
  - no AI provider call.
- [ ] **Discovery screen:**
  - a "Related Discoveries" section after Claims, in the Library row layout;
  - hidden when the feature is off, when the Discovery has no embedding yet, or when none is close enough.
- [ ] **After a text edit**, the list follows the new embedding once it is computed.
- [ ] **Tests:**
  - the limit of 5;
  - the threshold;
  - excluding the Discovery itself;
  - no embedding yet;
  - `off`;
  - isolation.
- [ ] **Playwright** (`EMBEDDINGS=fake`): two Discoveries that share words list each other.
