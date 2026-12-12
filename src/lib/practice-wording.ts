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
