# 11: Quotas and the global cap

Status: ready-for-agent
Blocked by: 08

Spec: [M1 spec](../spec.md) stories 11, 12, 78; "Quota and spending"; [AI spec](../../../AI_SPEC.md) §1, §5; [UX spec](../../../UX_SPEC.md) §3.11, §4.

## What to build

Each user has a monthly AI budget in USD. They see how much they have used in Settings, and a notice in the Library at 80%. When it runs out, AI steps are skipped with a clear reason while capture and every manual feature keep working. A global monthly cap protects the operator: when reached, steps wait as *pending* and resume after it resets.

## Acceptance criteria

- [x] The per-user budget and the global cap are configuration values.
- [x] Before each call the gateway checks remaining budget against the task's worst-case cost.
- [x] Out of budget: steps are *skipped* with `quota_reached`; capture and manual features are unaffected.
- [x] Global cap reached: steps stay *pending* and a structured log entry alerts the operator; they run once the month resets.
- [x] Months are calendar months in UTC; Settings shows the share used and the reset date.
- [x] The Library shows a notice at 80% usage.
- [x] Tests drive the month boundary with the Clock fake.

## Comments

**2026-12-07, implementation notes**

- **Configuration:** `AI_USER_MONTHLY_BUDGET_USD` (default 1) and `AI_GLOBAL_MONTHLY_CAP_USD` (default 8), read by both the web app and the worker. The cap defaults below P6's hard limit of about USD 10 at the provider, so the app pauses before the provider starts refusing calls. Both values were confirmed by the user on 2026-12-08.
- **The check happens in the gateway, before every call:** this month's spending (sum of `ai_usage.cost_usd` since midnight UTC on the 1st), plus the call's worst case, must fit. The worst case is the prompt (estimated at 3 characters per token, on the cautious side) plus the task's output-token limit, at the model's price. The global cap is checked first, then the user's budget. A refused call reaches no provider and writes no usage row.
- **Outcomes:** `quota_reached` skips the step, which the user can retry after the reset. `global_cap_reached` keeps the step pending, with that reason and its next attempt set to the 1st of next month; the sweep queues it once the month has reset. An error-level `ai.global_cap_reached` log entry (cap and task, no content) alerts the operator, once per refused call.
- **Concurrency:** with up to 4 steps running at once, they can each pass the check before any is metered, so spending can go over by at most a few calls' worst case (a fraction of a cent).
- **Display:** Settings has an "AI quota" bar (`<meter>`) and "You've used N% of this month's AI budget. It resets on 1 January." The percentage is rounded down. The Library shows the same notice, with a link to Settings, from 80%. The Discovery page adds the reset date to the quota message, and shows "Processing is paused for everyone…" under Waiting for a step paused by the cap. A paused step no longer triggers the 5 s refresh. The reset date is shown in UTC (`LocalDate`'s new `utc` option), so it reads "1 January" in every time zone.
- **Development stand-in:** `fake:echo` is now priced like Haiku, so the limits behave as in the beta during development. It reports no tokens, so it never spends anything.
- **Tests (fake clock):** skipped at the budget with capture and Notes unaffected; a call refused because its worst case would not fit; only the current UTC month counted across 30 November → 1 December; a retry working after the reset; share and reset date; the global cap keeping the step pending and alerting, the sweep ignoring it until 1 January and then running it; and limits parsing.
- **Verified end to end** on the production build with `fake:echo`: with `AI_USER_MONTHLY_BUDGET_USD=0.0001`, every step showed "Not processed" with the budget message and reset date, a Note could still be added, and Settings showed the bar. With `AI_GLOBAL_MONTHLY_CAP_USD=0.0001`, steps stayed "Waiting" with "Processing is paused for everyone…", and the log had the error-level alert without content. The 80% Library notice was not reached end to end, because the stand-in spends nothing; it is a simple threshold on the tested `getQuotaStatus`.
