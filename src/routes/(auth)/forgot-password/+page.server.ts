import { formText } from "#lib/server/forms.ts";
import { requestPasswordReset } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import { clientIp, SIGN_UP_MESSAGES, THROTTLED_MESSAGE } from "#lib/server/auth-messages.ts";
import { fail } from "@sveltejs/kit";
import type { Actions } from "./$types";

export const actions: Actions = {
  default: async (event) => {
    const form = await event.request.formData();
    const email = formText(form, "email");
    const app = await getApp();
    const result = await requestPasswordReset(app, email, clientIp(event));
    if (!result.ok) {
      return result.reason === "throttled"
        ? fail(429, { message: THROTTLED_MESSAGE, email })
        : fail(400, { message: SIGN_UP_MESSAGES.email_invalid, email });
    }
    // The same answer whether or not the email has an account (UX spec §3.2).
    return { sent: true };
  },
};
