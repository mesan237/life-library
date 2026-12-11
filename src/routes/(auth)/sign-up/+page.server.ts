import { formText } from "#lib/server/forms.ts";
import { signUp, startGoogleSignUp } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import { googleErrorMessage, SIGN_UP_MESSAGES } from "#lib/server/auth-messages.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url }) => {
  const { googleEnabled } = await getApp();
  return {
    googleEnabled,
    googleError: googleErrorMessage(url.searchParams.get("error"), "sign-up"),
  };
};

export const actions: Actions = {
  create: async ({ request }) => {
    const form = await request.formData();
    const input = {
      invitationCode: formText(form, "invitationCode"),
      email: formText(form, "email"),
      password: formText(form, "password"),
      acceptedDisclosure: formText(form, "acceptedDisclosure") === "on",
    };

    const { auth } = await getApp();
    const result = await signUp(auth, input, request.headers);
    if (!result.ok) {
      return fail(400, {
        reason: result.reason,
        message: SIGN_UP_MESSAGES[result.reason],
        invitationCode: input.invitationCode,
        email: input.email,
      });
    }
    redirect(303, "/library");
  },
  // "Continue with Google": the same form's invitation code and confirmation (UX spec §3.1).
  google: async ({ request }) => {
    const form = await request.formData();
    const input = {
      invitationCode: formText(form, "invitationCode"),
      acceptedDisclosure: formText(form, "acceptedDisclosure") === "on",
    };
    const app = await getApp();
    if (!app.googleEnabled) error(404, "Not Found");
    const result = await startGoogleSignUp(app, input, request.headers);
    if (!result.ok) {
      return fail(400, {
        reason: result.reason,
        message: SIGN_UP_MESSAGES[result.reason],
        invitationCode: input.invitationCode,
        email: formText(form, "email"),
      });
    }
    redirect(303, result.url);
  },
};
