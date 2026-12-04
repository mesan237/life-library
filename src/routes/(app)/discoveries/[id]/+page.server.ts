import { formText } from "#lib/server/forms.ts";
import { getApp, requireUser } from "#lib/server/app.ts";
import {
  addNote,
  deleteDiscovery,
  deleteNote,
  editNote,
  getDiscovery,
  REVIEW_STATUSES,
  setReviewStatus,
  type NoteFailure,
  type ReviewStatus,
} from "#lib/server/library/index.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const noteMessages: Record<NoteFailure, string> = {
  not_found: "That Note no longer exists.",
  text_empty: "Write something in the Note.",
  text_too_long: "The Note is too long. Keep it under 10,000 characters.",
};

export const load: PageServerLoad = async ({ locals, params, url }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  const discovery = await getDiscovery({ db }, user.id, params.id);
  if (!discovery) error(404, "Discovery not found");
  return {
    discovery,
    justCaptured: url.searchParams.has("captured"),
    confirmDelete: url.searchParams.has("delete"),
    editingNoteId: url.searchParams.get("editNote"),
  };
};

const isReviewStatus = (value: string): value is ReviewStatus =>
  (REVIEW_STATUSES as readonly string[]).includes(value);

export const actions: Actions = {
  review: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const status = formText(await request.formData(), "status");
    if (!isReviewStatus(status)) return fail(400, { message: "Unknown review status." });
    const { db } = await getApp();
    if (!(await setReviewStatus({ db }, user.id, params.id, status)))
      error(404, "Discovery not found");
    redirect(303, `/discoveries/${params.id}`);
  },

  delete: async ({ locals, params }) => {
    const user = requireUser(locals);
    const { db } = await getApp();
    if (!(await deleteDiscovery({ db }, user.id, params.id))) error(404, "Discovery not found");
    redirect(303, "/library?deleted");
  },

  addNote: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const text = formText(await request.formData(), "text");
    const { db, clock } = await getApp();
    const result = await addNote({ db, clock }, user.id, params.id, text);
    if (!result.ok) return fail(400, { noteMessage: noteMessages[result.reason], noteText: text });
    redirect(303, `/discoveries/${params.id}`);
  },

  editNote: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const noteId = formText(form, "noteId");
    const text = formText(form, "text");
    const { db, clock } = await getApp();
    const result = await editNote({ db, clock }, user.id, noteId, text);
    if (!result.ok)
      return fail(400, {
        editMessage: noteMessages[result.reason],
        editNoteId: noteId,
        editText: text,
      });
    redirect(303, `/discoveries/${params.id}`);
  },

  deleteNote: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const { db } = await getApp();
    await deleteNote({ db }, user.id, formText(await request.formData(), "noteId"));
    redirect(303, `/discoveries/${params.id}`);
  },
};
