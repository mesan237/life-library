import { formText } from "#lib/server/forms.ts";
import { randomUUID } from "node:crypto";
import { getApp, requireUser } from "#lib/server/app.ts";
import { captureText, isSingleUrl, type CaptureFailure } from "#lib/server/library/index.ts";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const messages: Record<CaptureFailure | "url_not_yet", string> = {
  text_empty: "Write something to capture.",
  text_too_long: "That's too long. Keep it under 10,000 characters.",
  note_too_long: "The Note is too long. Keep it under 10,000 characters.",
  invalid_key: "Something went wrong. Please try again.",
  // Until ticket 15 (URL Capture) lands.
  url_not_yet:
    "Capturing links arrives in a later update. For now, write what you learned from it.",
};

export const load: PageServerLoad = ({ locals }) => {
  requireUser(locals);
  // One key per form shown: submitting the same form twice stores one Capture.
  return { idempotencyKey: randomUUID() };
};

export const actions: Actions = {
  default: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const input = {
      text: formText(form, "text"),
      note: formText(form, "note"),
      idempotencyKey: formText(form, "idempotencyKey"),
    };

    if (isSingleUrl(input.text)) {
      return fail(400, { message: messages.url_not_yet, ...input });
    }

    const { db, clock } = await getApp();
    const result = await captureText({ db, clock }, user.id, input);
    if (!result.ok) return fail(400, { message: messages[result.reason], ...input });
    // A replayed form whose Discovery was deleted since: nothing to show.
    if (result.discoveryId === null) redirect(303, "/library");
    redirect(303, `/discoveries/${result.discoveryId}?captured`);
  },
};
