// Reading the Practice form (UX spec §7.3) and wording its refusals, for the
// "Add a Practice" and "Edit" actions.
import { formText } from "./forms.ts";
import {
  PRACTICE_LIMITS,
  type CompletionFailure,
  type PracticeFailure,
  type PracticeInput,
  type ReviewFailure,
} from "./practice/index.ts";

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

/** Why a Completion or a schedule change was refused (UX spec §7.1, §7.4). */
export const COMPLETION_MESSAGES: Record<
  Exclude<CompletionFailure, "not_found"> | "schedule_empty",
  string
> = {
  wrong_kind: "This can't be marked that way.",
  not_adopted: "This Practice isn't adopted, so there's nothing to mark.",
  outside_window: "You can mark today and the two days before only.",
  before_start: "This Habit wasn't adopted yet on that day.",
  not_scheduled: "This Habit wasn't scheduled on that day.",
  waiting_for_risk_check:
    "We're checking the new title's risk. You can mark this Habit once that's done.",
  schedule_empty: "Choose at least one day for this Habit.",
};

/** Why an Experiment review was refused (UX spec §7.6). */
export const REVIEW_MESSAGES: Record<Exclude<ReviewFailure, "not_found">, string> = {
  not_in_experiment: "This Habit has no Experiment to review.",
  outcome_invalid: "Choose Keep it, Adjust and try again, or Drop it.",
  note_too_long: "Keep the note under 1,000 characters.",
  invalid_length: "Choose a length from 7 to 60 days.",
  title_empty: PRACTICE_MESSAGES.title_empty,
  title_too_long: PRACTICE_MESSAGES.title_too_long,
  schedule_empty: PRACTICE_MESSAGES.schedule_empty,
};

/** Why a Routine name was refused (UX spec §7.7). */
export const ROUTINE_MESSAGES = {
  name_empty: "Give the Routine a name.",
  name_too_long: "Keep the name under 60 characters.",
} as const;
