import { formText } from "#lib/server/forms.ts";
import { getApp, requireUser } from "#lib/server/app.ts";
import {
  addNote,
  addTags,
  listCategories,
  removeTag,
  setDiscoveryCategory,
  TAG_LIMITS,
  type TagFailure,
  deleteDiscovery,
  deleteNote,
  editNote,
  getDiscovery,
  REVIEW_STATUSES,
  setReviewStatus,
  type NoteFailure,
  type ReviewStatus,
} from "#lib/server/library/index.ts";
import { getSettings } from "#lib/server/account/index.ts";
import { getQuotaStatus, nextMonthStart } from "#lib/server/ai/index.ts";
import { latestEvaluations, latestVerdicts } from "#lib/server/evaluation/index.ts";
import { getProcessing, retryStep } from "#lib/server/processing/index.ts";
import { relatedDiscoveries } from "#lib/server/retrieval/index.ts";
import {
  practicesOfDiscovery,
  requestSuggestions,
  suggestionsOf,
} from "#lib/server/practice/index.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const noteMessages: Record<NoteFailure, string> = {
  not_found: "That Note no longer exists.",
  text_empty: "Write something in the Note.",
  text_too_long: "The Note is too long. Keep it under 10,000 characters.",
};

const tagMessages: Record<TagFailure, string> = {
  not_found: "Discovery not found.",
  tag_empty: "Type a Tag first.",
  tag_too_long: `Keep each Tag under ${String(TAG_LIMITS.nameLength)} characters.`,
};

export const load: PageServerLoad = async ({ locals, params, url, depends }) => {
  // The page polls this while processing runs (UX spec §4).
  depends("app:processing");
  const user = requireUser(locals);
  const { db, clock, limits, embeddings } = await getApp();
  const discovery = await getDiscovery({ db }, user.id, params.id);
  if (!discovery) error(404, "Discovery not found");
  const [settings, quota] = await Promise.all([
    getSettings(db, user.id),
    getQuotaStatus({ db, clock, limits }, user.id),
  ]);
  return {
    discovery,
    categories: await listCategories({ db }, user.id),
    processing: await getProcessing({ db }, user.id, discovery.id),
    // The newest Evaluation of each Claim (its status), and its latest completed Verdict.
    evaluations: Object.fromEntries(
      await latestEvaluations(
        { db },
        user.id,
        discovery.claims.map((claim) => claim.id)
      )
    ),
    verdicts: Object.fromEntries(
      await latestVerdicts(
        { db },
        user.id,
        discovery.claims.map((claim) => claim.id)
      )
    ),
    practices: await practicesOfDiscovery({ db }, user.id, discovery.id),
    suggestions: await suggestionsOf({ db }, user.id, discovery.id),
    // Hidden when search by meaning is off (P59, UX spec §8.3).
    related: embeddings ? await relatedDiscoveries({ db }, user.id, discovery.id) : [],
    // "Suggest Practices" is hidden, with the reason, when AI is off or the quota is used up.
    suggestBlocked: !settings?.aiEnabled
      ? ("ai_off" as const)
      : quota.share >= 1
        ? ("quota_reached" as const)
        : null,
    quotaResetsOn: nextMonthStart(clock.now()),
    justCaptured: url.searchParams.has("captured"),
    confirmDelete: url.searchParams.has("delete"),
    editingNoteId: url.searchParams.get("editNote"),
  };
};

const isReviewStatus = (value: string): value is ReviewStatus =>
  (REVIEW_STATUSES as readonly string[]).includes(value);

export const actions: Actions = {
  suggest: async ({ locals, params }) => {
    const user = requireUser(locals);
    const { db, clock, queue } = await getApp();
    const result = await requestSuggestions({ db, clock, queue }, user.id, params.id);
    if (!result.ok) error(404, "Discovery not found");
    redirect(303, `/discoveries/${params.id}#practices-title`);
  },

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

  retry: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const step = formText(await request.formData(), "step");
    const { db, clock, queue } = await getApp();
    const result = await retryStep({ db, clock, queue }, user.id, params.id, step);
    if (!result.ok && result.reason === "not_found") error(404, "Discovery not found");
    // A step that is no longer failed or skipped (another tab retried it) needs nothing.
    redirect(303, `/discoveries/${params.id}`);
  },

  setCategory: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const categoryId = formText(await request.formData(), "categoryId");
    const { db } = await getApp();
    const result = await setDiscoveryCategory({ db }, user.id, params.id, categoryId);
    if (!result.ok) {
      if (result.reason === "discovery_not_found") error(404, "Discovery not found");
      return fail(400, { categoryMessage: "That Category no longer exists. Choose another." });
    }
    redirect(303, `/discoveries/${params.id}`);
  },

  addTags: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const input = formText(await request.formData(), "tags");
    const { db, clock } = await getApp();
    const result = await addTags({ db, clock }, user.id, params.id, input);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Discovery not found");
      return fail(400, { tagMessage: tagMessages[result.reason], tagInput: input });
    }
    redirect(303, `/discoveries/${params.id}`);
  },

  removeTag: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const { db } = await getApp();
    await removeTag({ db }, user.id, params.id, formText(await request.formData(), "tag"));
    redirect(303, `/discoveries/${params.id}`);
  },

  deleteNote: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const { db } = await getApp();
    await deleteNote({ db }, user.id, formText(await request.formData(), "noteId"));
    redirect(303, `/discoveries/${params.id}`);
  },
};
