import { getApp, requireUser } from "#lib/server/app.ts";
import { getLatestEvaluation } from "#lib/server/evaluation/index.ts";
import { getClaim } from "#lib/server/library/index.ts";
import { retryClaimEvaluation } from "#lib/server/processing/index.ts";
import { error, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, params, depends }) => {
  // The page polls this while the Evaluation runs (UX spec §4).
  depends("app:processing");
  const user = requireUser(locals);
  const { db } = await getApp();
  const claim = await getClaim({ db }, user.id, params.id);
  if (!claim) error(404, "Claim not found");
  return { claim, evaluation: await getLatestEvaluation({ db }, user.id, claim.id) };
};

export const actions: Actions = {
  retry: async ({ locals, params }) => {
    const user = requireUser(locals);
    const { db, clock, queue } = await getApp();
    if (!(await getClaim({ db }, user.id, params.id))) error(404, "Claim not found");
    await retryClaimEvaluation({ db, clock, queue }, user.id, params.id);
    redirect(303, `/claims/${params.id}`);
  },
};
