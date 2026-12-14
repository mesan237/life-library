import {
  EXPERIMENT_LIMIT,
  getPracticeSettings,
  getSettings,
  scheduleDeletion,
  signOut,
  updatePracticeSettings,
  updateSettings,
} from "#lib/server/account/index.ts";
import { TIME_ZONES } from "#lib/server/local-date.ts";
import { getQuotaStatus } from "#lib/server/ai/index.ts";
import { formText } from "#lib/server/forms.ts";
import { getApp, requireUser } from "#lib/server/app.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db, clock, limits, vapidPublicKey, embeddings } = await getApp();
  const settings = await getSettings(db, user.id);
  if (!settings) error(404, "Account not found");
  const quota = await getQuotaStatus({ db, clock, limits }, user.id);
  const practice = await getPracticeSettings(db, user.id);
  if (!practice) error(404, "Account not found");
  return {
    settings,
    practice,
    timeZones: TIME_ZONES,
    limitRange: EXPERIMENT_LIMIT,
    vapidPublicKey,
    searchByMeaning: embeddings,
    quota,
    saved: url.searchParams.has("saved"),
  };
};

export const actions: Actions = {
  save: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const language = formText(form, "preferredLanguage");
    if (language !== "en" && language !== "fr") return fail(400, { message: "Choose a language." });
    const { db } = await getApp();
    await updateSettings(db, user.id, {
      aiEnabled: formText(form, "aiEnabled") === "on",
      preferredLanguage: language,
    });
    redirect(303, "/settings?saved");
  },

  /** Practices (UX spec §7.10): time zone and the limit on Habits in an Experiment. */
  savePractices: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const { db } = await getApp();
    const reminder = formText(form, "reminderTime");
    const result = await updatePracticeSettings(db, user.id, {
      timeZone: formText(form, "timeZone"),
      experimentLimit: Number(formText(form, "experimentLimit")),
      reminderTime: reminder === "" ? null : Number(reminder),
    });
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Account not found");
      return fail(400, {
        practiceMessage:
          result.reason === "time_zone_invalid"
            ? "Choose a time zone from the list."
            : result.reason === "reminder_invalid"
              ? "Choose a reminder time from the list."
              : "Choose a number from 1 to 10.",
      });
    }
    redirect(303, "/settings?saved");
  },

  // UX spec §3.11: confirmed by typing DELETE; the user is then signed out everywhere.
  deleteAccount: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    if (formText(form, "confirmation").trim() !== "DELETE") {
      return fail(400, { deleteMessage: "Type DELETE to confirm." });
    }
    const { auth, db, clock, mailer } = await getApp();
    await signOut(auth, request.headers);
    const scheduledFor = await scheduleDeletion({ db, clock, mailer }, user.id);
    if (!scheduledFor) redirect(303, "/sign-in");
    redirect(303, `/sign-in?deletion=${scheduledFor.toISOString()}`);
  },

  signOut: async ({ request }) => {
    const { auth } = await getApp();
    await signOut(auth, request.headers);
    redirect(303, "/sign-in");
  },
};
