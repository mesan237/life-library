import { getApp, requireUser } from "#lib/server/app.ts";
import { claimIdsWithVerdict, type Verdict } from "#lib/server/evaluation/index.ts";
import {
  listCategories,
  listSources,
  listTags,
  REVIEW_STATUSES,
  type ReviewStatus,
  type SearchFilters,
} from "#lib/server/library/index.ts";
import { getSettings } from "#lib/server/account/index.ts";
import { getQuotaStatus } from "#lib/server/ai/index.ts";
import { formText } from "#lib/server/forms.ts";
import {
  answerSources,
  askQuestion,
  deleteAllQuestions,
  deleteQuestion,
  getQuestion,
  listQuestions,
  retryQuestion,
  searchLibrary,
} from "#lib/server/retrieval/index.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import { VERDICT_LABELS } from "#lib/verdict-wording.ts";
import type { Actions, PageServerLoad } from "./$types";

const isVerdict = (value: string | null): value is Verdict =>
  value !== null && value in VERDICT_LABELS;
const isStatus = (value: string | null): value is ReviewStatus =>
  value !== null && (REVIEW_STATUSES as readonly string[]).includes(value);

/**
 * A GET search (UX spec §3.9, §8.1): the address holds the query, so results can
 * be bookmarked. Words and meaning in one list when search by meaning is on (P58).
 */
export const load: PageServerLoad = async ({ locals, url, depends }) => {
  // The page refreshes this while a question runs (UX spec §8.2).
  depends("app:ask");
  const user = requireUser(locals);
  const { db, clock, limits, embedQuery } = await getApp();
  const params = url.searchParams;
  const query = (params.get("q") ?? "").slice(0, 200);
  const verdict = params.get("verdict");
  const status = params.get("status");
  const page = Math.max(0, Number.parseInt(params.get("page") ?? "0", 10) || 0);

  const [categories, tags, sources] = await Promise.all([
    listCategories({ db }, user.id),
    listTags({ db }, user.id, { limit: 200 }),
    listSources({ db }, user.id),
  ]);
  const filters: SearchFilters = {
    categoryId: params.get("category") ?? undefined,
    tag: params.get("tag") ?? undefined,
    sourceId: params.get("source") ?? undefined,
    reviewStatus: isStatus(status) ? status : undefined,
    claimIds: isVerdict(verdict) ? await claimIdsWithVerdict({ db }, user.id, verdict) : undefined,
  };
  const searched = query !== "" || Object.values(filters).some((value) => value !== undefined);
  const results = searched
    ? await searchLibrary({ db, embedQuery }, user.id, { query, filters, page })
    : { results: [], hasMore: false, byMeaning: false };

  return {
    ask: await askData({ db, clock, limits }, user.id, url.searchParams.get("question")),
    query,
    selected: {
      category: filters.categoryId ?? "",
      tag: filters.tag ?? "",
      source: filters.sourceId ?? "",
      verdict: isVerdict(verdict) ? verdict : "",
      status: filters.reviewStatus ?? "",
    },
    options: {
      categories: categories.map((c) => ({ value: c.id, label: c.name })),
      tags: tags.map((t) => ({ value: t.name, label: t.name })),
      sources: sources.map((s) => ({ value: s.id, label: s.name })),
    },
    searched,
    page,
    ...results,
  };
};

/** Ask My Library (UX spec §8.2): why it's unavailable, the questions, and the one shown. */
async function askData(
  deps: Pick<Awaited<ReturnType<typeof getApp>>, "db" | "clock" | "limits">,
  userId: string,
  questionId: string | null
) {
  const { db } = deps;
  const [settings, quota, questions] = await Promise.all([
    getSettings(db, userId),
    getQuotaStatus(deps, userId),
    listQuestions({ db }, userId),
  ]);
  const blocked = !settings?.aiEnabled
    ? ("ai_off" as const)
    : quota.share >= 1
      ? ("quota_reached" as const)
      : null;
  const current = questionId
    ? await getQuestion({ db }, userId, questionId)
    : (questions[0] ?? null);
  return {
    blocked,
    resetsOn: quota.resetsOn,
    questions: questions.map(({ id, question, status, createdAt }) => ({
      id,
      question,
      status,
      createdAt,
    })),
    current,
    sources:
      current?.status === "completed" ? await answerSources({ db }, userId, current.citedIds) : [],
  };
}

const MESSAGES = {
  question_empty: "Type a question.",
  question_too_long: "Keep the question under 500 characters.",
} as const;

export const actions: Actions = {
  ask: async ({ locals, request }) => {
    const user = requireUser(locals);
    const question = formText(await request.formData(), "question");
    const { db, clock, queue } = await getApp();
    const result = await askQuestion({ db, clock, queue }, user.id, question);
    if (!result.ok) return fail(400, { askMessage: MESSAGES[result.reason], question });
    redirect(303, `/search?question=${result.questionId}`);
  },

  retryQuestion: async ({ locals, request }) => {
    const user = requireUser(locals);
    const id = formText(await request.formData(), "id");
    const { db, clock, queue } = await getApp();
    if (!(await retryQuestion({ db, clock, queue }, user.id, id))) error(404, "Question not found");
    redirect(303, `/search?question=${id}`);
  },

  deleteQuestion: async ({ locals, request }) => {
    const user = requireUser(locals);
    const id = formText(await request.formData(), "id");
    const { db } = await getApp();
    if (!(await deleteQuestion({ db }, user.id, id))) error(404, "Question not found");
    redirect(303, "/search?deleted");
  },

  deleteAllQuestions: async ({ locals }) => {
    const user = requireUser(locals);
    const { db } = await getApp();
    await deleteAllQuestions({ db }, user.id);
    redirect(303, "/search?deleted");
  },
};
