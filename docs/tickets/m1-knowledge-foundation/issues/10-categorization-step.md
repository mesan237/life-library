# 10: Categorization step

Status: ready-for-agent
Blocked by: 06, 08

Spec: [M1 spec](../spec.md) stories 45, 46; [AI spec](../../../AI_SPEC.md) §3.3.

## What to build

When a Discovery is processed, the AI chooses its Category from the user's own list (Uncategorized if none fits) and suggests Tags, reusing existing Tags where they fit. The user can change both afterwards.

## Acceptance criteria

- [ ] The categorization step sends the Discovery text, the user's Categories (ids and names) and up to 50 of their most used Tags.
- [ ] A Category id not in the list fails the step with `invalid_output`; the AI never creates a Category.
- [ ] Up to 5 Tags are saved, normalised as in ticket 06.
- [ ] A Category the user already changed by hand is not overwritten by a later retry.
- [ ] Tests cover a valid result, an unknown Category id, and Tag normalisation.
