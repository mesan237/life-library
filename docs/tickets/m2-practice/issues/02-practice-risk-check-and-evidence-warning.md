# 02: Practice risk check and evidence warning

Status: ready-for-agent
Blocked by: 01

Spec: [M2 spec](../spec.md) stories 12, 16, 45, 54–55; "Practices" (Risk level, evidence warning), "Practice risk check"; P27, P41, P42, P48; [AI spec](../../../AI_SPEC.md) §3.9; [UX spec](../../../UX_SPEC.md) §7.4, §7.8.

## What to build

Each Practice has a current Risk level and evidence warning, which its page shows.

- **Risk level:** the higher of its Discovery's Claims and an AI check of its own wording.
- **Evidence warning:** shown when the latest Verdict of any of the Discovery's Claims is *Not supported*.

## Acceptance criteria

- [ ] The worker runs the `assess_practice_risk` job. It's queued on create and on every title change, and it follows the M1 step rules:
  - skipped with a reason when AI is off or the quota is used up;
  - pending while the global cap is reached;
  - transient errors are retried;
  - invalid output fails without a retry.
- [ ] Only the result for the current title is kept. An older check never overwrites a newer title's result.
- [ ] A Practice's Risk level is computed when it's read, never stored as a snapshot:
  - the highest of the Claims and the completed wording check;
  - "not checked" whenever the check isn't completed.
- [ ] The evidence warning follows the latest Evaluation of each Claim. An older *Not supported* that a newer Verdict replaced doesn't count.
- [ ] The Practice page and the Practices list show:
  - the Risk badge and message;
  - the evidence warning;
  - "Checking risk…" while the check runs;
  - the "couldn't check" message, with Retry when the check failed.

  The page refreshes while the check runs.
- [ ] Logs carry only ids, statuses and reasons.
- [ ] Tests:
  - highest-wins;
  - pending, skipped and failed checks;
  - AI off;
  - a newer title replacing an older check;
  - re-extraction changing the level shown;
  - the latest-Verdict rule;
  - isolation.
