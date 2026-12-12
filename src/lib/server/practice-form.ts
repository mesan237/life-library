// Reading the Practice form (UX spec §7.3) and wording its refusals, for the
// "Add a Practice" and "Edit" actions.
import { formText } from "./forms.ts";
import { PRACTICE_LIMITS, type PracticeFailure, type PracticeInput } from "./practice/index.ts";

export const PRACTICE_MESSAGES: Record<PracticeFailure | "discovery_not_found", string> = {
  kind_invalid: "Choose Habit or Action.",
  title_empty: "Give the Practice a title.",
  title_too_long: `Keep the title under ${String(PRACTICE_LIMITS.titleLength)} characters.`,
  why_too_long: "Keep the why under 1,000 characters.",
  schedule_empty: "Choose at least one day for this Habit.",
  discovery_not_found: "That Discovery no longer exists.",
};

/** The form's values, as typed, plus the input for the Practice module. */
export function readPracticeForm(form: FormData) {
  const input = {
    kind: formText(form, "kind"),
    title: formText(form, "title"),
    why: formText(form, "why"),
    weekdays: form
      .getAll("weekday")
      .map((value) => Number(value))
      .filter((day) => Number.isInteger(day)),
  } satisfies PracticeInput;
  return input;
}
