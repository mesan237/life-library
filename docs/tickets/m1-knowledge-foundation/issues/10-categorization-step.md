# 10: Categorization step

Status: ready-for-agent
Blocked by: 06, 08

Spec: [M1 spec](../spec.md) stories 45, 46; [AI spec](../../../AI_SPEC.md) §3.3.

## What to build

When a Discovery is processed, the AI chooses its Category from the user's own list (Uncategorized if none fits) and suggests Tags, reusing existing Tags where they fit. The user can change both afterwards.

## Acceptance criteria

- [x] The categorization step sends the Discovery text, the user's Categories (ids and names) and up to 50 of their most used Tags.
- [x] A Category id not in the list fails the step with `invalid_output`; the AI never creates a Category.
- [x] Up to 5 Tags are saved, normalised as in ticket 06.
- [x] A Category the user already changed by hand is not overwritten by a later retry.
- [x] Tests cover a valid result, an unknown Category id, and Tag normalisation.

## Comments

**2026-12-07, implementation notes**

- **Categorization step:** a third step kind, `categorization`, runs in parallel with Claims and Summary (the Processing list shows Claims, Category and Tags, Summary, in that order). Migration 0007 gives Discoveries captured earlier a pending categorization step.
- **Local ids:** the model sees the user's Categories as `c1: Exercise … c9: Uncategorized` (the list's own order) instead of database ids, which a model can garble, and the step maps the answer back. An id that was not sent, including a real database id, fails the step with `invalid_output`. The AI spec's `{ id, name }` input is kept, with the ids local to the call (the same approach §3.6 uses for Evidence candidates).
- **Task checks in the gateway:** `TaskDefinition` has an optional `check(output, input)` run after the schema, so a failed check is metered as `invalid_output` too. `categorize` uses it for the Category id.
- **Hand-picked Categories are kept:** `discoveries.category_chosen_by_user` is set when the user picks a Category on the Discovery page. After that, a categorization result (on a retry, for example) still adds its Tags but leaves the Category alone. Moving Discoveries to Uncategorized when a Category is deleted does not change the marker.
- **Tags:** at most 5 Tags of 1 to 30 characters each, per AI spec §3.3; more fails the step. They are normalised exactly as when the user adds Tags (shared `attachTags`), added to any Tags the Discovery already has, and never remove one. If the user removed an AI Tag, a later retry of this step adds it again; retries happen only by hand or after an error.
- **Input:** the Discovery text (never the Note), every Category, and up to 50 Tags, most used first (`listTags` takes a `limit` now).
- **Development stand-in:** `fake:echo` picks a Category whose name appears in the text, otherwise Uncategorized, and suggests no Tags.
- **Verified end to end** on the production build with `fake:echo` and curl: "Better sleep comes from a cool, dark room." filed under Sleep, "Rain is nice." left in Uncategorized, both shown on Library rows, every step completed and no errors in the log. Keeping a hand-picked Category is covered by tests, not end to end, since a step is only retried after it fails. Not run against a real model.
