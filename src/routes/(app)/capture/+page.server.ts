import { formText } from "#lib/server/forms.ts";
import { randomUUID } from "node:crypto";
import { getApp, requireUser } from "#lib/server/app.ts";
import {
  captureText,
  captureUrl,
  getSource,
  isSingleUrl,
  listSources,
  SOURCE_LIMITS,
  type CaptureFailure,
  type UrlCaptureFailure,
} from "#lib/server/library/index.ts";
import { log } from "#lib/server/log.ts";
import { queueDiscovery, queueSourceExtraction } from "#lib/server/processing/index.ts";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const messages: Record<CaptureFailure | UrlCaptureFailure, string> = {
  text_empty: "Write something to capture.",
  text_too_long: "That's too long. Keep it under 10,000 characters.",
  note_too_long: "The Note is too long. Keep it under 10,000 characters.",
  invalid_key: "Something went wrong. Please try again.",
  source_not_found: "That Source no longer exists. Choose or name another.",
  source_kind_invalid: "Choose what kind of Source this is.",
  source_name_empty: "Give the Source a name.",
  source_name_too_long: `Keep the Source name under ${String(SOURCE_LIMITS.nameLength)} characters.`,
  source_url_invalid: "The Source's web address doesn't look right. It should start with https://",
  source_url_required: "A URL Source needs its web address.",
  url_invalid: "That link doesn't look like a web address. It should start with https://",
  transcript_too_long: "That transcript is too long. Keep it under 500,000 characters.",
};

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
    idempotencyKey: randomUUID(),
    sourceNames: sources.map((source) => source.name),
    presetSource: presetSource && { id: presetSource.id, name: presetSource.name },
  };
};

/** The Source part of the form: a chosen Source id, or a name (and kind, address) to reuse or create. */
function sourceInput(form: FormData) {
  const id = formText(form, "sourceId");
  if (id) return { id };
  const name = formText(form, "sourceName");
  const url = formText(form, "sourceUrl");
  if (!name.trim() && !url.trim()) return undefined;
  return { name, url, kind: formText(form, "sourceKind") };
}

export const actions: Actions = {
  default: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const input = {
      text: formText(form, "text"),
      note: formText(form, "note"),
      idempotencyKey: formText(form, "idempotencyKey"),
    };
    const source = sourceInput(form);
    // Echoed back so a failed form keeps what was typed.
    const typed = {
      ...input,
      sourceId: formText(form, "sourceId"),
      sourceName: formText(form, "sourceName"),
      sourceKind: formText(form, "sourceKind"),
      sourceUrl: formText(form, "sourceUrl"),
      transcript: formText(form, "transcript"),
    };

    if (isSingleUrl(input.text)) {
      // A link: saved as a Source whose content is extracted (Source fields are for typed text).
      const { library, clock, queue } = await getApp();
      const result = await captureUrl(library, user.id, {
        url: input.text,
        note: input.note,
        transcript: formText(form, "transcript"),
        idempotencyKey: input.idempotencyKey,
      });
      if (!result.ok) return fail(400, { message: messages[result.reason], ...typed });
      if (result.extracting) {
        await queueSourceExtraction(
          { db: library.db, clock, queue },
          user.id,
          result.sourceId
        ).catch((error: unknown) => {
          log.error("capture.queue_failed", {
            category: error instanceof Error ? error.name : "unknown",
          });
        });
      }
      const query =
        result.duplicateOf && !result.extracting
          ? `?captured=${result.duplicateOf.capturedAt.toISOString()}`
          : "?new";
      redirect(303, `/sources/${result.sourceId}${query}`);
    }

    const { library, clock, queue } = await getApp();
    const result = await captureText(library, user.id, { ...input, source });
    if (!result.ok) return fail(400, { message: messages[result.reason], ...typed });
    if (result.created && result.discoveryId) {
      // The Discovery is saved; if queuing fails, the worker's sweep queues it later.
      await queueDiscovery({ db: library.db, clock, queue }, user.id, result.discoveryId).catch(
        (error: unknown) => {
          log.error("capture.queue_failed", {
            category: error instanceof Error ? error.name : "unknown",
          });
        }
      );
    }
    // A replayed form whose Discovery was deleted since: nothing to show.
    if (result.discoveryId === null) redirect(303, "/library");
    redirect(303, `/discoveries/${result.discoveryId}?captured`);
  },
};
