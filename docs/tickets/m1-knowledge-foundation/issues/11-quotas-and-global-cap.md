# 11: Quotas and the global cap

Status: ready-for-agent
Blocked by: 08

Spec: [M1 spec](../spec.md) stories 11, 12, 78; "Quota and spending"; [AI spec](../../../AI_SPEC.md) §1, §5; [UX spec](../../../UX_SPEC.md) §3.11, §4.

## What to build

Each user has a monthly AI budget in USD. They see how much they have used in Settings, and a notice in the Library at 80%. When it runs out, AI steps are skipped with a clear reason while capture and every manual feature keep working. A global monthly cap protects the operator: when reached, steps wait as *pending* and resume after it resets.

## Acceptance criteria

- [ ] The per-user budget and the global cap are configuration values.
- [ ] Before each call the gateway checks remaining budget against the task's worst-case cost.
- [ ] Out of budget: steps are *skipped* with `quota_reached`; capture and manual features are unaffected.
- [ ] Global cap reached: steps stay *pending* and a structured log entry alerts the operator; they run once the month resets.
- [ ] Months are calendar months in UTC; Settings shows the share used and the reset date.
- [ ] The Library shows a notice at 80% usage.
- [ ] Tests drive the month boundary with the Clock fake.
