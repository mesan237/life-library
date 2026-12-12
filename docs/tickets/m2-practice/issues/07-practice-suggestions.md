# 07: Practice suggestions

Status: done
Blocked by: 02

Spec: [M2 spec](../spec.md) stories 6–9, 54–55; "Practice suggestions"; P26, P39 (Discovery side); spec decision 2; [AI spec](../../../AI_SPEC.md) §3.8; [UX spec](../../../UX_SPEC.md) §7.8, §7.9.

## What to build

On a Discovery, the user asks the AI to suggest up to three Practices. They can edit a suggestion and add it to their Adoption Queue.

## Acceptance criteria

- [x] `practice_suggestion_set` table, one per Discovery (status, reason, up to 3 suggestions as JSON, created at), with ownership pairs. Asking again replaces the set.
- [x] The worker runs the `suggest_practices` job:
  - It follows the M1 step rules and quota accounting.
  - Its output is validated as AI_SPEC §3.8 says: `claim_ids` only from those sent, `schedule` null exactly for an Action, and no dose pattern.
  - High-risk Claims are never sent. Output that refers to one fails validation.
- [x] Discovery screen:
  - "Suggest Practices" with "Suggesting…", and the page refreshes while the job runs;
  - the suggestions, labelled as AI;
  - "Add to my queue", which opens the pre-filled form;
  - the §7.8 reasons for AI off, quota used, and no suggestions.
- [x] Saving a suggestion creates a queued Practice linked to the Discovery, and queues its risk check.
- [x] Export and purge cover the table.
- [x] Tests:
  - up to 3 stored;
  - High-risk exclusion;
  - each validation failure;
  - AI off and quota used;
  - replacement;
  - acceptance;
  - isolation.

## Comments

Implemented on `feat/07-practice-suggestions`.

- **Schema:** table `practice_suggestion_sets`, migration `0022_practice_suggestions`.
  - One row per Discovery (unique), with a composite foreign key to `discoveries` that cascades.
  - Its status, reason, retries and next attempt work as for a processing step.
  - `suggestions` is jsonb, with a check of 3 at most. Schedules are stored as ISO weekdays: every day is 1–7, "weekdays" is 1–5, and an Action has null.
- **AI task** `ai/tasks/suggest-practices.ts`:
  - Claims are sent with local ids (k1…), their Risk level and their latest Verdict.
  - Its check: every `claim_ids` entry was sent; `schedule` is null exactly for an Action; no dose or fasting length (`hasDose` reuses `doses()` from `assess_claim`, plus a fasting pattern in English and French).
  - The schema limits it to 3 suggestions, a title of 120 characters, a why of 200, and at least one Claim each.
  - The development model suggests one Habit from the first Claim.
- **Module** `practice/suggestions.ts`:
  - `requestSuggestions` replaces the set with a fresh one and queues it.
  - `runSuggestions` follows the M1 step rules and the quota.
    - High-risk Claims are filtered out before the call. If none is left, it completes with no suggestions and makes no call.
    - Only the run of the current request may save: a newer request resets `created_at`.
  - Also `suggestionsOf`, `suggestionOf` (pre-fills the form) and `sweepSuggestions` (part of the processing sweep).
  - The job kind is `suggestions`, with the urgent pg-boss priority, like the risk check.
- **Discovery page:**
  - "Suggest Practices" / "Suggest again", and "Suggesting…" with the 5-second refresh.
  - The suggestions sit in the "AI" panel, each with "Add to my queue".
  - The §7.8 reasons: when AI is off or the quota is used up, the button is replaced by the reason. "No Practices to suggest" shows when a set comes back empty.
- **Practice form:** `/practices/new?discovery=…&suggestion=N` pre-fills it and says "Filled in from an AI suggestion". Saving creates a queued Practice linked to the Discovery and queues its risk check, as any Practice does.
- **Export:** a `practiceSuggestions` list. The purge guard lists the table, and `seedLibrary` adds a set.
- **Tests:** `suggestions.test.ts` (16).
- **E2E:** `e2e/suggestions.spec.ts` (slot 17). It allows up to 100 s for the Discovery's Claim: in a parallel run, the normal Claims step can wait behind other tests' Evaluations.
