import { getApp, requireUser } from "#lib/server/app.ts";
import { getDiscovery } from "#lib/server/library/index.ts";
import { PRACTICE_MESSAGES, readPracticeForm } from "#lib/server/practice-form.ts";
import { createPractice, suggestionOf } from "#lib/server/practice/index.ts";
import { formText } from "#lib/server/forms.ts";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

/**
 * "Make this a Practice" links here with ?discovery=<id>, and "Add to my queue"
 * on a suggestion with &suggestion=<index>, which pre-fills the form (UX spec §7.9).
 */
export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  const discoveryId = url.searchParams.get("discovery");
  const discovery = discoveryId ? await getDiscovery({ db }, user.id, discoveryId) : null;
  const index = Number(url.searchParams.get("suggestion") ?? "");
  const suggestion =
    discovery && Number.isInteger(index) && url.searchParams.has("suggestion")
      ? await suggestionOf({ db }, user.id, discovery.id, index)
      : null;
  return {
    discovery: discovery ? { id: discovery.id, text: discovery.text } : null,
    suggestion,
  };
};

export const actions: Actions = {
  create: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const input = readPracticeForm(form);
    const discoveryId = formText(form, "discoveryId") || null;
    const { db, clockFor, queue } = await getApp();
    const clock = clockFor(user.id);
    const result = await createPractice({ db, clock, queue }, user.id, { ...input, discoveryId });
    if (!result.ok) return fail(400, { message: PRACTICE_MESSAGES[result.reason], ...input });
    redirect(303, `/practices/${result.practiceId}`);
  },
};
