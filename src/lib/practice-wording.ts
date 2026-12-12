// How Practices are named in the interface (UX spec §7). Safe to import in the browser.

export const PRACTICE_KIND_LABELS = { habit: "Habit", action: "Action" } as const;

export const PRACTICE_STATE_LABELS = {
  queued: "In the Adoption Queue",
  experimenting: "In an Experiment",
  established: "Established",
  inactive: "Inactive",
  open: "Open",
  done: "Done",
} as const;

/** Shown when the wording risk check didn't run or didn't finish (UX spec §7.4). */
export const RISK_UNCHECKED_MESSAGE =
  "We couldn't check this Practice's risk, so adopting it asks you to confirm first.";

/** The evidence warning (UX spec §7.8, P42). */
export const NOT_SUPPORTED_MESSAGE =
  "The research found no effect for this, or the opposite. You can still try it as an Experiment.";

/** ISO weekdays, 1 Monday … 7 Sunday. */
export const WEEKDAYS = [
  { day: 1, short: "Mon", long: "Monday" },
  { day: 2, short: "Tue", long: "Tuesday" },
  { day: 3, short: "Wed", long: "Wednesday" },
  { day: 4, short: "Thu", long: "Thursday" },
  { day: 5, short: "Fri", long: "Friday" },
  { day: 6, short: "Sat", long: "Saturday" },
  { day: 7, short: "Sun", long: "Sunday" },
] as const;

/** "Every day", or the chosen days in week order: "Mon, Wed, Fri". */
export function scheduleText(weekdays: readonly number[]): string {
  if (WEEKDAYS.every(({ day }) => weekdays.includes(day))) return "Every day";
  return WEEKDAYS.filter(({ day }) => weekdays.includes(day))
    .map(({ short }) => short)
    .join(", ");
}
