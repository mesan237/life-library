import { getApp, requireUser } from "#lib/server/app.ts";
import { formText } from "#lib/server/forms.ts";
import { REVIEW_MESSAGES } from "#lib/server/practice-form.ts";
import {
  EXPERIMENT_DAYS,
  experimentProgress,
  getPractice,
  reviewExperiment,
} from "#lib/server/practice/index.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

/** Experiment review (UX spec §7.6): the numbers, the why, a note and three choices. */
export const load: PageServerLoad = async ({ locals, params }) => {
  const user = requireUser(locals);
  const { db, clockFor } = await getApp();
  const practice = await getPractice({ db }, user.id, params.id);
  if (!practice) error(404, "Practice not found");
  const progress =
    practice.state === "experimenting"
      ? await experimentProgress({ db, clock: clockFor(user.id) }, user.id, practice.id)
      : null;
  if (!progress || progress.waitingForRiskCheck) redirect(303, `/practices/${practice.id}`);
  return { practice, progress, days: EXPERIMENT_DAYS };
};

export const actions: Actions = {
  review: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const values = {
      outcome: formText(form, "outcome"),
      note: formText(form, "note"),
      title: formText(form, "title"),
      weekdays: form.getAll("weekday").map((value) => Number(value)),
      experimentDays: formText(form, "experimentDays"),
    };
    const { db, clockFor, queue } = await getApp();
    const result = await reviewExperiment(
      { db, clock: clockFor(user.id), queue },
      user.id,
      params.id,
      {
        ...values,
        experimentDays: values.experimentDays === "" ? undefined : Number(values.experimentDays),
      }
    );
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Practice not found");
      return fail(400, { message: REVIEW_MESSAGES[result.reason], ...values });
    }
    redirect(303, `/practices/${params.id}?reviewed=${result.outcome}`);
  },
};
