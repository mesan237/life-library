import { formText } from "#lib/server/forms.ts";
import { resetPassword } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import { SIGN_UP_MESSAGES } from "#lib/server/auth-messages.ts";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ url }) => ({ token: url.searchParams.get("token") ?? "" });

export const actions: Actions = {
  default: async ({ request }) => {
    const form = await request.formData();
    const { auth } = await getApp();
    const result = await resetPassword(auth, {
      token: formText(form, "token"),
      newPassword: formText(form, "newPassword"),
    });
    if (!result.ok) {
      return result.reason === "password_too_short"
        ? fail(400, { reason: result.reason, message: SIGN_UP_MESSAGES.password_too_short })
        : fail(400, {
            reason: result.reason,
            message: "This link has expired or has already been used.",
          });
    }
    redirect(303, "/sign-in?password-changed");
  },
};
