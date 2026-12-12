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

/** Adoption is refused for High risk (UX spec §7.8, P40). */
export const HIGH_RISK_BLOCK_MESSAGE =
  "This can't be adopted in Life Library: it involves medication, fasting or treating a medical condition. Talk to a health professional.";

/** Adoption is refused at the limit (UX spec §7.8, P34). */
export function limitMessage(limit: number): string {
  const habits = limit === 1 ? "1 Habit" : `${String(limit)} Habits`;
  return `You already have ${habits} in an Experiment. Review or end one first, or raise the limit in Settings.`;
}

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

/** Practice suggestions (UX spec §7.8, §7.9). */
export const SUGGESTIONS_AI_OFF = "Suggestions need AI, which is turned off.";
export const SUGGESTIONS_QUOTA =
  "You've used this month's AI budget. Suggestions are available again on";
export const NO_SUGGESTIONS =
  "No Practices to suggest: this Discovery doesn't contain something to act on.";
