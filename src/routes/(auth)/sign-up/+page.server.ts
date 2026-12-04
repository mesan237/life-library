import { formText } from "#lib/server/forms.ts";
import { signUp, type SignUpFailure } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions } from "./$types";

// Wording from the UX spec, §3.1.
const messages: Record<SignUpFailure, string> = {
  invitation_invalid:
    "Life Library is in a private beta, open by invitation only. Check your code or ask the person who invited you.",
  invitation_used: "This invitation has already been used.",
  email_taken: "An account with this email already exists.",
  email_invalid: "Enter a valid email address.",
  password_too_short: "Use at least 10 characters for your password.",
  disclosure_required: "Please confirm that you understand how your content is processed.",
};

export const actions: Actions = {
  default: async ({ request }) => {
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
        message: messages[result.reason],
        invitationCode: input.invitationCode,
        email: input.email,
      });
    }
    redirect(303, "/library");
  },
};
