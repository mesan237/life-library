// Practice module: checking and tidying what the user typed for a Practice.
// Re-exported from ./index.
import { PRACTICE_KINDS, type PRACTICE_STATES } from "../db/schema";
import { tidyWeekdays } from "./schedule";

export type PracticeKind = (typeof PRACTICE_KINDS)[number];
export type PracticeState = (typeof PRACTICE_STATES)[number];

export const PRACTICE_LIMITS = { titleLength: 120, whyLength: 1_000 } as const;

/** ISO weekdays: 1 Monday … 7 Sunday. */
export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7] as const;

export type PracticeInput = {
  kind: string;
  title: string;
  why?: string | undefined;
  /** ISO weekdays, for a Habit; ignored for an Action. */
  weekdays?: readonly number[] | undefined;
};

export type PracticeFailure =
  "kind_invalid" | "title_empty" | "title_too_long" | "why_too_long" | "schedule_empty";

/** Characters as Postgres counts them (code points), so limits agree with the table's checks. */
export const lengthOf = (value: string) => Array.from(value).length;

export function tidy(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

const isKind = (value: string): value is PracticeKind =>
  (PRACTICE_KINDS as readonly string[]).includes(value);

type CheckedInput = {
  kind: PracticeKind;
  title: string;
  why: string | null;
  weekdays: number[] | null;
};

/** Checks and tidies what the user typed. The why is kept as written, apart from outer whitespace. */
export function checkPracticeInput(
  input: PracticeInput
): { ok: true; practice: CheckedInput } | { ok: false; reason: PracticeFailure } {
  const kind = input.kind.trim();
  if (!isKind(kind)) return { ok: false, reason: "kind_invalid" };
  const title = tidy(input.title);
  if (!title) return { ok: false, reason: "title_empty" };
  if (lengthOf(title) > PRACTICE_LIMITS.titleLength) return { ok: false, reason: "title_too_long" };
  const why = input.why?.normalize("NFC").trim() ? input.why.normalize("NFC").trim() : null;
  if (why && lengthOf(why) > PRACTICE_LIMITS.whyLength)
    return { ok: false, reason: "why_too_long" };
  let weekdays: number[] | null = null;
  if (kind === "habit") {
    weekdays = tidyWeekdays(input.weekdays ?? []);
    if (weekdays.length === 0) return { ok: false, reason: "schedule_empty" };
  }
  return { ok: true, practice: { kind, title, why, weekdays } };
}
