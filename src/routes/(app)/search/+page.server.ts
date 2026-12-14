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
import { searchLibrary } from "#lib/server/retrieval/index.ts";
import { VERDICT_LABELS } from "#lib/verdict-wording.ts";
import type { PageServerLoad } from "./$types";

const isVerdict = (value: string | null): value is Verdict =>
  value !== null && value in VERDICT_LABELS;
const isStatus = (value: string | null): value is ReviewStatus =>
  value !== null && (REVIEW_STATUSES as readonly string[]).includes(value);

/**
 * A GET search (UX spec §3.9, §8.1): the address holds the query, so results can
 * be bookmarked. Words and meaning in one list when search by meaning is on (P58).
 */
export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db, embedQuery } = await getApp();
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
