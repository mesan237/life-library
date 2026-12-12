import { getApp, requireUser } from "#lib/server/app.ts";
import { formText } from "#lib/server/forms.ts";
import { COMPLETION_MESSAGES } from "#lib/server/practice-form.ts";
import { setActionDone, setHabitDone, todayView } from "#lib/server/practice/index.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

/** 0 today, 1 yesterday, 2 two days ago; anything else is today. */
const daysAgoOf = (value: string | null) => {
  const days = Number(value);
  return days === 1 || days === 2 ? days : 0;
};

const backTo = (daysAgo: number) => (daysAgo ? `/today?day=${String(daysAgo)}` : "/today");

export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db, clockFor } = await getApp();
  const clock = clockFor(user.id);
  return { today: await todayView({ db, clock }, user.id, daysAgoOf(url.searchParams.get("day"))) };
};

export const actions: Actions = {
  // Plain form posts, so marking works before the page's JavaScript loads (spec decision 7).
  habit: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const { db, clockFor } = await getApp();
    const clock = clockFor(user.id);
    const result = await setHabitDone(
      { db, clock },
      user.id,
      formText(form, "practice"),
      formText(form, "date"),
      formText(form, "done") === "1"
    );
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Practice not found");
      return fail(409, { message: COMPLETION_MESSAGES[result.reason] });
    }
    redirect(303, backTo(daysAgoOf(formText(form, "day"))));
  },

  action: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const { db, clockFor } = await getApp();
    const clock = clockFor(user.id);
    const result = await setActionDone(
      { db, clock },
      user.id,
      formText(form, "practice"),
      formText(form, "done") === "1"
    );
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Practice not found");
      return fail(409, { message: COMPLETION_MESSAGES[result.reason] });
    }
    redirect(303, backTo(daysAgoOf(formText(form, "day"))));
  },
};
