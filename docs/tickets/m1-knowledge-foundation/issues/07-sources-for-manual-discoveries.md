# 07: Sources for manual Discoveries

Status: ready-for-agent
Blocked by: 04

Spec: [M1 spec](../spec.md) stories 14, 15, 66, 67; P20; [UX spec](../../../UX_SPEC.md) §3.3, §3.8.

## What to build

When capturing text, a user can attach an optional Source (a person, a book, a URL or something else), either by picking one they named before or by creating one. Each Source has a page listing its Discoveries, and a Sources list is reachable from the Library.

## Acceptance criteria

- [ ] The Capture screen's Source field searches the user's Sources as they type, or creates a new one with a kind (person, book, URL, other).
- [ ] A Discovery has at most one Source; one Source can have many Discoveries.
- [ ] The Source page shows name, kind, URL if any, and its Discoveries; name and details are editable.
- [ ] "Add a Discovery by hand" on a Source opens Capture with the Source pre-filled.
- [ ] The Sources list shows name, kind and number of Discoveries, most recently used first.
- [ ] The Discovery page links to its Source.
- [ ] Tests cover reuse of a Source and isolation between users.
