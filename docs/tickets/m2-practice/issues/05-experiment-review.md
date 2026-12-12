# 05: Experiment progress and review

Status: ready-for-agent
Blocked by: 04

Spec: [M2 spec](../spec.md) stories 21–29; "Experiments"; P37–P39, P46–P48; spec decisions 5 and 6; [UX spec](../../../UX_SPEC.md) §7.4, §7.6.

## What to build

The user sees how an Experiment is going. When it ends, or earlier if they choose, they review it: keep the Habit, adjust it and try again, or drop it. They can also stop an Established Habit, and put an inactive one back in the queue.

## Acceptance criteria

- [ ] Progress: "Day N of L" and "done on D of S scheduled days", computed as in the spec, using the schedule versions.
- [ ] Review due is derived from the user's local date: it starts on the end date. No job sets it.
- [ ] Review operations: integrate, adjust and drop, with an optional note of up to 1,000 characters, either on or after the end date, or early with "Review now".
- [ ] Adjust:
  - The user can change the schedule, the title and the length.
  - A title change queues the risk check. The new Experiment starts only once the Practice isn't High.
  - It replaces the reviewed Experiment without rechecking the limit.
- [ ] An Established Habit can be stopped (it becomes inactive). An inactive Habit can go back to `queued`, and adopting it again runs every check.
- [ ] Pages:
  - the review page, with its dates, counts, the user's why, a note and the three choices;
  - the review-due prompt on Today;
  - the progress and actions on the Practice page.
- [ ] The test server can set the fake clock, so Playwright can reach an Experiment's end.
- [ ] Tests (fake clock):
  - progress counts only scheduled days;
  - review due on the last day;
  - each outcome;
  - adjust with and without a title change, including High after the change;
  - review now;
  - stop;
  - back to the queue and adopt again;
  - isolation.
- [ ] Playwright: review an Experiment at its end.
