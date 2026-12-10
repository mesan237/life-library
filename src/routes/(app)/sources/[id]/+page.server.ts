import { formText } from "#lib/server/forms.ts";
import { getApp, requireUser } from "#lib/server/app.ts";
import {
  getSource,
  listDiscoveries,
  SOURCE_LIMITS,
  updateSource,
  type SourceFailure,
} from "#lib/server/library/index.ts";
import {
  getExtraction,
  queueSourceExtraction,
  requestExtraction,
  retryExtraction,
  type RequestExtractionFailure,
} from "#lib/server/processing/index.ts";
import { captureUrl } from "#lib/server/library/index.ts";
import { youtubeVideoId } from "#lib/youtube.ts";
import { randomUUID } from "node:crypto";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const messages: Record<SourceFailure, string> = {
  kind_invalid: "Choose what kind of Source this is.",
  name_empty: "Give the Source a name.",
  name_too_long: `Keep the name under ${String(SOURCE_LIMITS.nameLength)} characters.`,
  url_invalid: "That web address doesn't look right. It should start with https://",
  url_required: "A URL Source needs its web address.",
};

export const load: PageServerLoad = async ({ locals, params, url, depends }) => {
  // The page polls this while the extraction runs (UX spec §4).
  depends("app:processing");
  const user = requireUser(locals);
  const { db } = await getApp();
  const source = await getSource({ db }, user.id, params.id);
  if (!source) error(404, "Source not found");
  const cursor = url.searchParams.get("cursor") ?? undefined;
  return {
    source,
    page: await listDiscoveries({ db }, user.id, { sourceId: source.id, cursor }),
    editing: url.searchParams.has("edit"),
    extraction: await getExtraction({ db }, user.id, source.id),
    isVideo: source.url !== null && youtubeVideoId(source.url) !== null,
    confirmReextract: url.searchParams.has("reextract"),
    // One key per form shown: a transcript sent twice is stored once.
    idempotencyKey: randomUUID(),
    // Set when the user captured this URL again (UX spec §3.3): when it was first captured.
    capturedBefore: (() => {
      const value = url.searchParams.get("captured");
      const date = value ? new Date(value) : null;
      return date && !Number.isNaN(date.getTime()) ? date : null;
    })(),
  };
};

const extractionMessages: Record<RequestExtractionFailure, string> = {
  not_found: "This Source has no link to read.",
  ai_off: "AI is turned off. Turn it on in Settings first.",
  in_progress: "This Source is already being read.",
  nothing_extracted_yet: "Find more works once a first extraction has finished.",
};

/** "Find more" and "Re-extract" (stories 25, 27; UX spec §3.8). */
async function extract(locals: App.Locals, sourceId: string, kind: "find_more" | "re_extract") {
  const user = requireUser(locals);
  const { db, clock, queue } = await getApp();
  const result = await requestExtraction({ db, clock, queue }, user.id, sourceId, kind);
  if (!result.ok) return fail(400, { extractionMessage: extractionMessages[result.reason] });
  redirect(303, `/sources/${sourceId}`);
}

export const actions: Actions = {
  findMore: ({ locals, params }) => extract(locals, params.id, "find_more"),
  reextract: ({ locals, params }) => extract(locals, params.id, "re_extract"),
  /** "Paste transcript" (UX spec §4): a new Capture of the video with its transcript, and a new run. */
  transcript: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const { library, clock, queue } = await getApp();
    const source = await getSource({ db: library.db }, user.id, params.id);
    if (!source?.url || !youtubeVideoId(source.url)) error(404, "Video not found");
    const transcript = formText(form, "transcript");
    if (!transcript.trim()) return fail(400, { transcriptMessage: "Paste the transcript first." });
    const result = await captureUrl(library, user.id, {
      url: source.url,
      transcript,
      idempotencyKey: formText(form, "idempotencyKey"),
    });
    if (!result.ok)
      return fail(400, {
        transcriptMessage:
          result.reason === "transcript_too_long"
            ? "That transcript is too long. Keep it under 500,000 characters."
            : "Something went wrong. Please try again.",
      });
    if (result.extracting)
      await queueSourceExtraction({ db: library.db, clock, queue }, user.id, result.sourceId);
    redirect(303, `/sources/${result.sourceId}`);
  },

  retry: async ({ locals, params }) => {
    const user = requireUser(locals);
    const { db, clock, queue } = await getApp();
    if (!(await getSource({ db }, user.id, params.id))) error(404, "Source not found");
    await retryExtraction({ db, clock, queue }, user.id, params.id);
    redirect(303, `/sources/${params.id}`);
  },

  edit: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const details = {
      kind: formText(form, "kind"),
      name: formText(form, "name"),
      url: formText(form, "url"),
    };
    const { db } = await getApp();
    const result = await updateSource({ db }, user.id, params.id, details);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Source not found");
      return fail(400, { message: messages[result.reason], ...details });
    }
    redirect(303, `/sources/${params.id}`);
  },
};
