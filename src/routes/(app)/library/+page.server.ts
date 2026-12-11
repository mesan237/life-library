import { formText } from "#lib/server/forms.ts";
import { getApp, requireUser } from "#lib/server/app.ts";
import {
  countByReviewStatus,
  listDiscoveries,
  REVIEW_STATUSES,
  setReviewStatus,
  type ReviewStatus,
} from "#lib/server/library/index.ts";
import { getQuotaStatus } from "#lib/server/ai/index.ts";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export type Tab = ReviewStatus | "all";
const TABS: readonly Tab[] = [...REVIEW_STATUSES, "all"];
const isTab = (value: string | null): value is Tab =>
  value !== null && (TABS as readonly string[]).includes(value);

export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db, clock, limits } = await getApp();
  const counts = await countByReviewStatus({ db }, user.id);
  const quota = await getQuotaStatus({ db, clock, limits }, user.id);
  const requested = url.searchParams.get("status");
  // UX spec §3.5: Unreviewed is the default tab when it has Discoveries in it.
  const tab: Tab = isTab(requested) ? requested : counts.unreviewed > 0 ? "unreviewed" : "all";
  const cursor = url.searchParams.get("cursor") ?? undefined;
  const page = await listDiscoveries({ db }, user.id, {
    cursor,
    reviewStatus: tab === "all" ? undefined : tab,
  });
  return {
    tab,
    counts,
    page,
    isFirstPage: !cursor,
    total: counts.unreviewed + counts.kept + counts.archived,
    justDeleted: url.searchParams.has("deleted"),
    deletionCancelled: url.searchParams.has("deletion-cancelled"),
    // UX spec §3.11: a notice on the Library from 80% of the monthly AI budget.
    quotaNotice: quota.share >= 0.8 ? quota : null,
  };
};

export const actions: Actions = {
  review: async ({ locals, request, url }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const discoveryId = formText(form, "discoveryId");
    const status = formText(form, "status");
    if (!(REVIEW_STATUSES as readonly string[]).includes(status)) return fail(400);
    const { db } = await getApp();
    await setReviewStatus({ db }, user.id, discoveryId, status as ReviewStatus);
    const tab = url.searchParams.get("status");
    redirect(303, isTab(tab) ? `/library?status=${tab}` : "/library");
  },
};
