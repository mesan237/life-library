import { formText } from "#lib/server/forms.ts";
import { signIn, startGoogleSignIn } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import { clientIp, googleErrorMessage, THROTTLED_MESSAGE } from "#lib/server/auth-messages.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url }) => {
  const { googleEnabled } = await getApp();
  return {
    googleEnabled,
    googleError: googleErrorMessage(url.searchParams.get("error"), "sign-in"),
  };
};

export const actions: Actions = {
  signIn: async (event) => {
    const form = await event.request.formData();
    const input = { email: formText(form, "email"), password: formText(form, "password") };

    const app = await getApp();
    const result = await signIn(app, input, event.request.headers, clientIp(event));
    if (!result.ok) {
      const message =
        result.reason === "throttled" ? THROTTLED_MESSAGE : "Email or password is incorrect.";
      return fail(result.reason === "throttled" ? 429 : 400, { message, email: input.email });
    }
    redirect(303, "/library");
  },
  google: async ({ request }) => {
    const { auth, googleEnabled } = await getApp();
    if (!googleEnabled) error(404, "Not Found");
    const { url } = await startGoogleSignIn(auth, request.headers);
    redirect(303, url);
  },
};
