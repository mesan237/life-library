import { getPracticeSettings } from "#lib/server/account/index.ts";
import { getApp, requireUser } from "#lib/server/app.ts";
import { formText } from "#lib/server/forms.ts";
import { addDays, localDate } from "#lib/server/local-date.ts";
import {
  activeExperiments,
  adoptPractice,
  EXPERIMENT_DAYS,
  getPractice,
  risksOf,
} from "#lib/server/practice/index.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

/** Adoption (UX spec §7.5): the warnings in order, then the length and the button. */
export const load: PageServerLoad = async ({ locals, params }) => {
  const user = requireUser(locals);
  const { db, clockFor } = await getApp();
  const clock = clockFor(user.id);
  const practice = await getPractice({ db }, user.id, params.id);
  if (!practice) error(404, "Practice not found");
  if (practice.state !== "queued") redirect(303, `/practices/${practice.id}`);
  const [risks, settings, running] = await Promise.all([
    risksOf({ db }, user.id, [practice]),
    getPracticeSettings(db, user.id),
    activeExperiments({ db }, user.id),
  ]);
  const risk = risks.get(practice.id);
  if (!risk || !settings) error(404, "Practice not found");
  const today = localDate(clock.now(), settings.timeZone);
  return {
    practice,
    risk,
    running,
    limitReached: practice.kind === "habit" && running.length >= settings.experimentLimit,
    today,
    defaultEnd: addDays(today, EXPERIMENT_DAYS.default - 1),
    days: EXPERIMENT_DAYS,
  };
};

const MESSAGES = {
  high_risk: "This can't be adopted: it is High risk.",
  acknowledgment_required: "Tick “I understand” under each warning first.",
  limit_reached: "You've reached your limit of Habits in an Experiment.",
  invalid_length: "Choose a length from 7 to 60 days.",
  not_queued: "This Practice has already been adopted.",
} as const;

export const actions: Actions = {
  adopt: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const days = formText(form, "experimentDays");
    const { db, clockFor } = await getApp();
    const clock = clockFor(user.id);
    const result = await adoptPractice({ db, clock }, user.id, params.id, {
      experimentDays: days === "" ? undefined : Number(days),
      acknowledgedElevated: formText(form, "acknowledgedElevated") === "on",
      acknowledgedNotSupported: formText(form, "acknowledgedNotSupported") === "on",
    });
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Practice not found");
      return fail(400, { message: MESSAGES[result.reason], experimentDays: days });
    }
    redirect(303, `/practices/${params.id}?adopted`);
  },
};
