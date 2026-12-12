// The daily reminder's text (UX spec §7.8, P49): a count only, never Habit names,
// because it shows on the lock screen. Used by the service worker.

export function reminderText(count: number): string {
  return count === 1 ? "1 Habit left today" : `${String(count)} Habits left today`;
}

/** Shown in Settings when this browser can't receive push (UX spec §7.8). */
export const IOS_REMINDER_NOTE =
  "On iPhone, reminders work once Life Library is on your home screen (iOS 16.4 or later): Share → Add to Home Screen.";

/** The reminder times offered: every 15 minutes, as minutes after midnight and "HH:MM". */
export const REMINDER_TIMES = Array.from({ length: 96 }, (_, index) => {
  const minutes = index * 15;
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return { minutes, label: `${hh}:${mm}` };
});
