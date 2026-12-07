import { getSettings, signOut, updateSettings } from "#lib/server/account/index.ts";
import { getQuotaStatus } from "#lib/server/ai/index.ts";
import { formText } from "#lib/server/forms.ts";
import { getApp, requireUser } from "#lib/server/app.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db, clock, limits } = await getApp();
  const settings = await getSettings(db, user.id);
  if (!settings) error(404, "Account not found");
  const quota = await getQuotaStatus({ db, clock, limits }, user.id);
  return { settings, quota, saved: url.searchParams.has("saved") };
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

  signOut: async ({ request }) => {
    const { auth } = await getApp();
    await signOut(auth, request.headers);
    redirect(303, "/sign-in");
  },
};
