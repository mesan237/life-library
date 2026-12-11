import { formText } from "#lib/server/forms.ts";
import { randomUUID } from "node:crypto";
import { getApp, requireUser } from "#lib/server/app.ts";
import {
  CAPTURE_FIELD_NAMES,
  submitCapture,
  type CaptureFields,
} from "#lib/server/capture-submission.ts";
import { getSource, listSources } from "#lib/server/library/index.ts";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  const sourceId = url.searchParams.get("source");
  const [sources, presetSource] = await Promise.all([
    listSources({ db }, user.id),
    sourceId ? getSource({ db }, user.id, sourceId) : null,
  ]);
  return {
    // One key per form shown: submitting the same form twice stores one Capture.
    // (With JavaScript the page replaces it, because a page kept for offline use is shown many times.)
    idempotencyKey: randomUUID(),
    sourceNames: sources.map((source) => source.name),
    presetSource: presetSource && { id: presetSource.id, name: presetSource.name },
  };
};

export const actions: Actions = {
  default: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const fields = Object.fromEntries(
      CAPTURE_FIELD_NAMES.map((name) => [name, formText(form, name)])
    ) as CaptureFields;

    const result = await submitCapture(await getApp(), user.id, fields);
    // The fields are echoed back so a failed form keeps what was typed.
    if (!result.ok) return fail(400, { message: result.message, ...fields });
    redirect(303, result.location);
  },
};
