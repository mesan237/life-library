# M2: Practice

Status: needs-triage (draft, awaiting the operator's approval)

Vocabulary follows [GLOSSARY.md](../../../GLOSSARY.md). Product decisions P1–P50 are in [PRODUCT.md](../../PRODUCT.md); M2's are P26–P29 and P33–P50. ADRs are in [docs/adr/](../../adr/). This spec does not override any of them; the decisions it adds are listed under *Further Notes* for confirmation. Screens and wording are in [UX_SPEC.md](../../UX_SPEC.md) §7, and the two new AI tasks in [AI_SPEC.md](../../AI_SPEC.md) §3.8–3.9.

## Problem Statement

M1 helps people keep what they learn and see how well it holds up. Knowing is not doing: a well-supported idea about sleep or money changes nothing until the person tries it, and most attempts to change many things at once fail. People also tend to adopt advice because it sounds convincing, not because it holds up, and some advice is unsafe to act on alone.

A person who has kept a few Discoveries needs:

- a way to turn one into something concrete to do, either once or on a schedule;
- a gentle structure for trying a new Habit for a few weeks and then deciding, honestly, whether to keep it;
- a limit on how many new things they try at once;
- a clear warning before acting on something risky or unsupported, and a hard stop for what is unsafe to try without a health professional;
- a daily view of what to do today, on a low-end phone, with an optional reminder.

## Solution

M2 adds Practices to Life Library. A user can:

- **Create Practices**, Habits or Actions, from a Discovery or on their own, and ask the AI on demand to suggest up to three for a Discovery. New Practices wait in the **Adoption Queue**.
- **Adopt** a Practice deliberately. Adoption checks the Practice's Risk level (High is blocked; Elevated needs an acknowledgment), warns when its Claims are *Not supported*, and enforces the limit on active Experiments.
- **Run an Experiment**: adopting a Habit starts a trial of 21 days by default. When it ends, the user reviews it and chooses to integrate (the Habit becomes Established), adjust (a new Experiment starts), or drop.
- **Record Completions** on a **Today** screen that lists today's Habits, grouped by Routine, and the open Actions.
- **Group Habits into Routines**, ordered and shown together.
- **Get one optional daily reminder** by web push.

Everything stays private to the user, is included in the export and the account purge, and works with AI off (with the risk precaution described below).

## User Stories

### Creating Practices

1. As a user, I want to turn a Discovery into a Practice, so that what I learned becomes something I do.
2. As a user, I want to write a Practice without a Discovery, so that I can track things I already want to try.
3. As a user, I want to say whether a Practice is a Habit (repeats on a schedule) or an Action (done once), so that it is tracked the right way.
4. As a user, I want to give a Habit a schedule of every day or chosen weekdays, so that it only appears on the days I intend to do it.
5. As a user, I want to note why I want a Practice, in my own words, so that I remember my reason when I review it.
6. As a user, I want to ask the AI to suggest up to three Practices for a Discovery, so that I get concrete ideas without writing them myself.
7. As a user, I want suggestions only when I ask for them, so that my AI budget is not spent without my decision.
8. As a user, I want to edit a suggestion before it goes into my Adoption Queue, so that it fits my life.
9. As a user, I want suggestions never to include dosages or anything derived from a High-risk Claim, so that the app does not push me toward unsafe actions.
10. As a user, I want new Practices to wait in an Adoption Queue, so that nothing is adopted without my decision.

### Adoption and safety

11. As a user, I want to adopt a Practice from the Adoption Queue when I am ready, so that I control what I take on.
12. As a user, I want a Practice's Risk level to reflect both the Claims it came from and its own wording, so that a risky Practice is recognised even when I wrote it myself.
13. As a user, I want a High-risk Practice to be impossible to adopt, with an explanation and advice to talk to a health professional, so that the app never helps me do something dangerous alone.
14. As a user, I want to acknowledge a warning before adopting an Elevated-risk Practice, so that I act knowingly.
15. As a user, I want to be warned before adopting a Practice whose Claims are *Not supported*, and still be allowed to try it, so that I decide with the evidence in view.
16. As a user, I want Adoption to be treated as Elevated while the risk check has not run, or when AI is off, so that skipping the check never makes a Practice look safe.
17. As a user, I want to be stopped when I already have as many Habits in an Experiment as my limit allows, with a clear explanation, so that I don't take on too much at once.
18. As a user, I want to set that limit between 1 and 10, so that it suits me.
19. As a user, I want my current Experiments to continue if I lower the limit, so that changing a setting never ends anything.

### Experiments

20. As a user, I want adopting a Habit to start an Experiment of 21 days by default, with a length I can choose from 7 to 60 days, so that I try it long enough to judge.
21. As a user, I want to see how an Experiment is going ("Day 5 of 21 · done on 4 of 5 scheduled days"), so that I know where I stand without streak pressure.
22. As a user, I want an Experiment to become *review due* on its last day, so that I'm prompted to decide.
23. As a user, I want to review an Experiment with its numbers, my reason and an optional note, so that the decision is informed.
24. As a user, I want to integrate a Habit that worked, so that it becomes Established and stops counting toward my limit.
25. As a user, I want to adjust a Habit (its schedule or wording) and start a new Experiment, so that I can try a better version.
26. As a user, I want to drop a Habit that didn't work, so that it stops appearing, and to put it back in the queue later if I change my mind.
27. As a user, I want to review an Experiment early, so that I don't have to wait when I already know.
28. As a user, I want to stop an Established Habit at any time, so that my list reflects what I actually do.
29. As a user, I want an adopted Practice's title to stay fixed except through "adjust", so that my history stays meaningful.
30. As a user, I want to change a Habit's schedule at any time, affecting only the days ahead, so that the past isn't rewritten.

### Today and Completions

31. As a user, I want a Today screen with the Habits scheduled for today and my open Actions, so that I see what to do at a glance.
32. As a user, I want to mark a Habit done for today, and undo it, so that my record is accurate.
33. As a user, I want to mark or unmark the two previous days, so that a forgotten evening isn't lost.
34. As a user, I want days to follow my time zone, detected automatically and editable in Settings, so that "today" means my today.
35. As a user, I want reviews that are due shown first on Today, so that I don't miss them.
36. As a user, I want to mark an Action done, so that it leaves my to-do list.
37. As a user, I want to see my Adoption Queue's size on Today, so that I remember what I'm considering.

### Routines

38. As a user, I want to group Habits into an ordered Routine, such as an evening wind-down, so that I do them together.
39. As a user, I want Today to show each Routine's Habits together and in order, so that the screen matches how I live.
40. As a user, I want each Habit in a Routine to keep its own schedule, so that a weekday-only Habit doesn't appear on weekends.
41. As a user, I want to rename, reorder, and delete Routines, so that they stay current; deleting a Routine keeps its Habits.

### Practices list and Discoveries

42. As a user, I want a Practices page listing the Adoption Queue, Habits in an Experiment, Established Habits, Actions, and inactive Practices, so that I can find any Practice.
43. As a user, I want a Discovery to list the Practices made from it, so that I see what I did with it.
44. As a user, I want Practices to survive deleting their Discovery (P29), so that my history isn't lost.
45. As a user, I want a Practice to show the current risk and evidence warnings after Adoption, without undoing anything, so that I stay informed (P48).
46. As a user, I want to delete a Practice, after confirming, with its Experiments and Completions, so that I can remove what I no longer want recorded.

### Reminders

47. As a user, I want one optional daily reminder at a time I choose, in 15-minute steps, so that I remember to do today's Habits.
48. As a user, I want the reminder only when a scheduled Habit is still not done, so that I'm not nagged for nothing.
49. As a user, I want the reminder to show only a count, never Habit names, so that my lock screen stays private.
50. As a user, I want to turn reminders on per device and off at any time, so that I control where they appear.
51. As an iPhone user, I want to be told that reminders need the app installed on my home screen (iOS 16.4 or later), so that I know why they aren't available in the browser.

### Data ownership and AI settings

52. As a user, I want Practices, Experiments, Completions, Routines, suggestions and reminder subscriptions in my export, so that I own my history.
53. As a user, I want all of it purged when my account is deleted, so that nothing remains.
54. As a user with AI off, I want every Practice feature to keep working except suggestions, so that AI stays optional (P11).
55. As a user who has used this month's AI budget, I want suggestions and risk checks to wait or skip with a clear reason, as M1 steps do, so that nothing is lost.

## Implementation Decisions

### Modules

A new **Practice** module owns Practices, Experiments, Completions, Routines, Practice suggestions and the Practice risk check result (ARCHITECTURE, principle 1). Other modules call its public operations only.

- **Practice** reads a Discovery's Claims, their Risk levels and latest Verdicts through Library and Evaluation's public operations. It never reads their tables.
- **Library** gains nothing new except a read operation the Practice module needs (a Discovery's Claims with Risk levels and latest Verdicts), if no existing one fits. Deleting a Discovery sets the Practice's Discovery link to null (P29): a foreign key with `on delete set null`.
- **Processing / worker** runs the two new AI jobs (suggestions, risk check) and the reminder job, through pg-boss as in M1.
- **Account** gains the settings: time zone, limit on active Experiments, reminder time; and the export and purge cover the new tables.
- **Notifications** (new, small): web-push subscriptions and sending, behind a **Push sender** port.

Every operation takes the acting user and scopes all access to that user, as in M1.

### Ports to the outside world (seam 2)

M1's ports stay. New:

- **Push sender**: sends one encrypted message to one subscription and reports success, "subscription gone" (the push service answered 404 or 410), or a transient failure. Production uses the `web-push` library with VAPID keys from Fly secrets. A fake records messages and can be scripted to answer "gone".

The **Clock** port gains no new method; local dates are computed from `clock.now()` and the user's time zone.

### Practices

A Practice holds:

- **title** (1–120 characters), **kind** (`habit` or `action`), an optional **why** (the user's words, up to 1,000 characters);
- an optional **Discovery link** (nullable, set to null if the Discovery is deleted);
- for a Habit, a **schedule**: every day, or a set of weekdays (at least one);
- **state**:
  - Habit: `queued` → `experimenting` → `established` or `inactive`; `inactive` can go back to `queued`;
  - Action: `queued` → `open` → `done`;
- the **wording risk check**: status (`pending`, `running`, `completed`, `skipped`, `failed`, with a reason as for M1 steps) and the resulting Risk level;
- for a Habit, an optional **Routine** and its position in it;
- timestamps.

**Risk level (P27, P41).** A Practice's Risk level is the highest of:

- the Risk levels of its Discovery's Claims (none if it has no Discovery, or the Discovery has no Claims);
- its wording check, once completed.

While the wording check is not completed (pending, running, skipped because AI is off or the quota is used up, or failed), Adoption is treated as **Elevated** (P41): it needs the acknowledgment. The check is queued when a Practice is created and whenever its title changes (in the queue, or through "adjust"). The title of an adopted Practice is otherwise fixed (P46).

**Evidence warning (P28, P42).** The warning appears when any Claim of the Practice's Discovery has a latest Evaluation with the Verdict *Not supported*.

The Risk level and the warning are computed when they are shown and when the user adopts, never stored as a snapshot, so they follow later re-extraction and new Evaluations. They never undo an Adoption (P48).

### Adoption

`adoptPractice(user, practiceId, { experimentDays?, acknowledgedElevated, acknowledgedNotSupported })` succeeds only if, in one transaction:

1. the Practice is `queued` and belongs to the user;
2. its Risk level is not High;
3. if its Risk level is Elevated (including "not checked yet"), `acknowledgedElevated` is true;
4. if the evidence warning applies, `acknowledgedNotSupported` is true;
5. for a Habit, the user's active Experiments (status active or review due) are fewer than their limit, counted under a row lock on the user so two parallel Adoptions can't both pass;
6. for a Habit, `experimentDays` is between 7 and 60 (default 21).

A Habit becomes `experimenting` and gets a new Experiment starting on the user's local today. An Action becomes `open`. Each refusal returns a typed reason (`high_risk`, `acknowledgment_required`, `limit_reached`, `not_queued`, `invalid_length`), with the wording in UX_SPEC §7.

### Experiments

An Experiment holds its Practice, **start date** and **end date** (local dates; end = start + length − 1), its **status**, and after review its **outcome** (`integrated`, `adjusted`, `dropped`), **review note** (optional, up to 1,000 characters) and review time.

- **Status** is `active` until the user's local date reaches the end date, then *review due*. Review due is derived from the date, not set by a job. Both count toward the limit.
- **Review now** (P47) lets the user review an active Experiment before its end date; the end date is not changed and the review records the actual review time.
- **Progress**: "Day N of L" (today's offset from the start, capped at L) and "done on D of S scheduled days", where S counts the scheduled days from the start to the earlier of today and the end date, and D counts the Completions on those days.
- **Review outcomes:**
  - **integrated**: the Habit becomes `established`;
  - **adjusted**: the user may change the schedule and the title; if the title changed, the wording check is queued and the new Experiment starts only once the Practice is not High; the new Experiment starts on local today with a length chosen again (default: the previous length). It replaces the reviewed one, so the limit is not checked again;
  - **dropped**: the Habit becomes `inactive`.
- **Stop** (P47): an Established Habit can be stopped and becomes `inactive`. An inactive Habit can be put back in the queue (`queued`); adopting it again starts a new Experiment and goes through every check again.

### Completions

A Completion is a Practice, a **local date** and a creation time. There is at most one per Habit per date (unique constraint), and one for an Action (marking it done).

- A Habit can be marked or unmarked for local today and the two previous days (P36), and only on a day its schedule includes, as the schedule stood on that day. Schedule changes apply from the day they are made (P46); the schedule history needed for this is kept as dated schedule versions.
- A Completion is recorded only while the Habit is `experimenting` or `established`.
- Completions are kept when an Experiment ends, so Established Habits keep their record.

### Time zone

Each user has an IANA **time zone** (for example `America/Toronto`, `Africa/Douala`). It is empty until the app first sees the browser's zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`) after sign-in, which it then stores; the user can change it in Settings, and a manual choice is never overwritten by detection. Until it is set, UTC is used. Local dates are computed on the server with `Intl` (Node includes full time-zone data).

### Routines

A Routine has a name (1–60 characters) and a position among the user's Routines. A Habit belongs to at most one Routine, with a position in it. Deleting a Routine keeps its Habits (they become ungrouped). Only Habits that are `experimenting` or `established` appear on Today, so a Routine shows only those.

### Practice suggestions

"Suggest Practices" on a Discovery queues a **suggestion job** (AI task `suggest_practices`, AI_SPEC §3.8). The page shows "Suggesting…" and refreshes every 5 s while it runs, as for M1 processing. The job follows M1's step rules: skipped when AI is off or the quota is used up; pending while the global cap is reached; transient errors retried, invalid output failed without retry.

The latest suggestion set per Discovery is stored (status, reason, up to 3 suggestions, created time), so reloading costs nothing; asking again replaces it. Accepting a suggestion opens the Practice form pre-filled; saving creates a `queued` Practice linked to the Discovery, and its wording check is queued like any other.

Suggestions are never created from High-risk Claims, and none are offered when the Discovery has no Claim worth acting on (AI_SPEC §3.8). "Suggest Practices" is hidden, with the reason, when AI is off or the quota is used up.

### Practice risk check

A **risk check job** (AI task `assess_practice_risk`, AI_SPEC §3.9) classifies the Practice's title and why with the M1 Risk rubric (P12), choosing the higher level when unsure. Same step rules as above. A newer title supersedes a pending or running check: only the result for the current title is kept.

### Today

For the user's local date (or one of the two previous days, chosen with a switch):

1. Experiments that are review due;
2. Habits scheduled that day that are `experimenting` or `established`, grouped by Routine in order, then the ungrouped ones, each with its done state;
3. open Actions;
4. the Adoption Queue's size, linking to the Practices page.

### Reminders

- **Settings**: a reminder time in 15-minute steps, or off. Per device, the user turns on push from Settings (a button, because browsers require a user gesture), which stores a **push subscription** (endpoint, keys, created time) for that user. Turning it off on a device deletes that subscription.
- **Job**: a pg-boss schedule every 15 minutes. For each user with a reminder time, if the user's local time is within the 15-minute slot starting at that time, no reminder has been sent for that local date, and at least one Habit scheduled that day is not done, it sends "N Habits left today" (P49) to each of the user's subscriptions and records the local date as reminded.
- Subscriptions the push service reports as gone are deleted. Transient failures are logged by category and not retried that day.
- The service worker shows the notification and opens Today when it is tapped.
- The payload holds only the count; logs hold ids and outcomes only.
- iOS: push works only for the installed app (iOS 16.4 or later); Settings explains this when push is unavailable.

### Data shape (indicative)

New tables, each with the owning user's id and every query filtered on it:

- **practice** (title, kind, why, discovery link, state, wording-check status, reason and level, routine and position);
- **practice_schedule** (practice, weekdays, valid from local date): dated versions of a Habit's schedule;
- **experiment** (practice, start date, end date, outcome, review note, reviewed at);
- **completion** (practice, local date; unique per practice and date);
- **routine** (name, position);
- **practice_suggestion_set** (discovery, status, reason, suggestions as JSON, created at; one per Discovery);
- **push_subscription** (endpoint unique, keys, created at), and on the user: time zone, limit on active Experiments (default 3), reminder time, last reminded local date.

Constraints enforce allowed states and kinds, the 1–60 and 7–60 ranges, the Completion uniqueness, and ownership pairs (child rows reference their parent together with the user id, as in M1).

### Privacy and security

- **Third parties:** the services page adds the browser push services (Apple, Google, Mozilla), which carry encrypted reminders containing only a count.
- **AI off:** no Practice content goes to the AI provider; suggestions are unavailable and the wording check is skipped (Adoption then needs the Elevated acknowledgment).
- **Logs:** ids, job kinds, statuses, reasons and counts only.
- **Secrets:** the VAPID private key lives in Fly secrets; the public key is served to the browser.
- **Export and purge:** every new table is included; the existing guard tests list every table with a user id and fail if one is missed.

### Performance

Today must fit the P14 budget: it is server-rendered, its JavaScript small, and the CI bundle check covers the new pages. Marking a Completion is a plain form post that also works before the page's JavaScript has loaded.

## Testing Decisions

Same principles and seams as M1: tests exercise public operations against PGlite with fakes for the model provider, clock, mailer and the new push sender.

**Seam 1 + 2 (most tests):**

- **Practices.** Create from a Discovery and standalone; schedule validation; title length; edit in the queue requeues the wording check; title fixed after Adoption.
- **Risk.** The highest of Claims and wording wins; High blocks Adoption; Elevated needs the acknowledgment; a pending, skipped or failed check counts as Elevated; AI off skips the check with its reason; a newer title supersedes an older check; a later re-extraction changes the shown level without undoing an Adoption.
- **Evidence warning.** A latest *Not supported* Verdict requires the acknowledgment; an older *Not supported* superseded by a newer Verdict does not.
- **Limit.** Adoption refused at the limit; review due still counts; Established and Actions never count; lowering the limit ends nothing; two parallel Adoptions at limit − 1 let exactly one through.
- **Experiments (fake clock and time zones).** Start and end dates in the user's zone; review due on the last day; progress counts only scheduled days; integrate, adjust (with and without a title change) and drop; review now; stop an Established Habit; put an inactive Habit back in the queue and adopt again.
- **Completions.** Mark and unmark today and the two previous days, refused on day −3, on an unscheduled day, and for queued or inactive Habits; one per date; schedule changes apply from their day only; dates around midnight in Toronto and Douala and across a daylight-saving change.
- **Routines.** Ordering, a Habit in one Routine at most, deleting a Routine keeps its Habits.
- **Suggestions.** Up to 3 stored; none for High-risk Claims (output containing one fails validation); skipped with AI off or quota used; asking again replaces the set; accepting creates a queued Practice.
- **Reminders.** Sent once in the right slot for the user's zone; not sent when every scheduled Habit is done or none is scheduled; "gone" subscriptions removed; never more than one per local date; the payload holds only the count.
- **Isolation.** For every new operation, user B cannot read or change user A's Practices, Experiments, Completions, Routines, suggestions or subscriptions.
- **Account.** The export includes every new table; the purge leaves nothing; deleting a Discovery keeps its Practices with the link removed.

**Seam 3 (Playwright):** create a Practice from a Discovery, adopt it through the Elevated acknowledgment, mark it done on Today before and after hydration, and review an Experiment with a fake clock set through the test server; the High block; Today on a phone-sized screen. Push delivery itself is not tested in the browser (the push service is external); the subscription flow is tested with the push permission granted in Playwright where Chromium allows it.

**Gates:** typecheck, lint, unit and integration tests, build, the bundle check and the Playwright tests, as in M1.

## Out of Scope

- Ask My Library, related Discoveries, semantic search, insights, deep research (M3).
- "N times a week" schedules, times of day per Habit, and per-Habit reminders.
- Email or SMS reminders; reminders without the installed app on iOS.
- Offline Completions (P45).
- Streaks, points, badges or any other gamification.
- Sharing Practices or Routines between users.
- Automatic Adoption of anything (invariant 6), and automatic suggestions.
- Health integrations (Apple Health, Google Fit) and wearables.
- Due dates for Actions.

## Further Notes

**Decisions this spec adds** (to be confirmed by the operator):

1. **A Habit belongs to at most one Routine.**
2. **Suggestions and risk checks run in the worker** as jobs, with the page refreshing while they run, as M1 processing does; they are not answered inside the web request.
3. **The time zone is detected once and stored**, never overwriting a manual choice; UTC until it is known.
4. **Schedules are versioned by date**, so a schedule change never alters which past days counted.
5. **Adjust replaces the Experiment** and doesn't recheck the limit; it does recheck risk when the title changes.
6. **Review due is derived from the date**, not set by a scheduled job.
7. **Marking a Completion works as a plain form post**, before the page's JavaScript loads.

**Open for Product HQ:** the warning wording in UX_SPEC §7 (with the M1 Risk wording, it needs review by someone with a medical or legal background, P12), and the reminder wording.

**This spec is the M2 PRD.**
