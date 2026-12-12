# 07: Practice suggestions

Status: ready-for-agent
Blocked by: 02

Spec: [M2 spec](../spec.md) stories 6–9, 54–55; "Practice suggestions"; P26, P39 (Discovery side); spec decision 2; [AI spec](../../../AI_SPEC.md) §3.8; [UX spec](../../../UX_SPEC.md) §7.8, §7.9.

## What to build

On a Discovery, the user asks the AI to suggest up to three Practices. They can edit a suggestion and add it to their Adoption Queue.

## Acceptance criteria

- [ ] `practice_suggestion_set` table, one per Discovery (status, reason, up to 3 suggestions as JSON, created at), with ownership pairs. Asking again replaces the set.
- [ ] The worker runs the `suggest_practices` job:
  - It follows the M1 step rules and quota accounting.
  - Its output is validated as AI_SPEC §3.8 says: `claim_ids` only from those sent, `schedule` null exactly for an Action, and no dose pattern.
  - High-risk Claims are never sent. Output that refers to one fails validation.
- [ ] Discovery screen:
  - "Suggest Practices" with "Suggesting…", and the page refreshes while the job runs;
  - the suggestions, labelled as AI;
  - "Add to my queue", which opens the pre-filled form;
  - the §7.8 reasons for AI off, quota used, and no suggestions.
- [ ] Saving a suggestion creates a queued Practice linked to the Discovery, and queues its risk check.
- [ ] Export and purge cover the table.
- [ ] Tests:
  - up to 3 stored;
  - High-risk exclusion;
  - each validation failure;
  - AI off and quota used;
  - replacement;
  - acceptance;
  - isolation.
