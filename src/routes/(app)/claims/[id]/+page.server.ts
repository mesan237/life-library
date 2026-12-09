import { getApp, requireUser } from "#lib/server/app.ts";
import { getEvaluationHistory } from "#lib/server/evaluation/index.ts";
import { getClaim } from "#lib/server/library/index.ts";
import {
  evaluateAgain,
  retryClaimEvaluation,
  type EvaluateAgainFailure,
} from "#lib/server/processing/index.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const againMessages: Record<Exclude<EvaluateAgainFailure, "not_found">, string> = {
  ai_off: "AI is turned off. Turn it on in Settings to evaluate this Claim again.",
  in_progress: "This Claim is already being evaluated.",
};

export const load: PageServerLoad = async ({ locals, params, depends }) => {
  // The page polls this while an Evaluation runs (UX spec §4).
  depends("app:processing");
  const user = requireUser(locals);
  const { db } = await getApp();
  const claim = await getClaim({ db }, user.id, params.id);
  if (!claim) error(404, "Claim not found");
  return { claim, history: await getEvaluationHistory({ db }, user.id, claim.id) };
};

export const actions: Actions = {
  again: async ({ locals, params }) => {
    const user = requireUser(locals);
    const { db, clock, queue } = await getApp();
    const result = await evaluateAgain({ db, clock, queue }, user.id, params.id);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Claim not found");
      return fail(400, { againMessage: againMessages[result.reason] });
    }
    redirect(303, `/claims/${params.id}`);
  },

  retry: async ({ locals, params }) => {
    const user = requireUser(locals);
    const { db, clock, queue } = await getApp();
    if (!(await getClaim({ db }, user.id, params.id))) error(404, "Claim not found");
    await retryClaimEvaluation({ db, clock, queue }, user.id, params.id);
    redirect(303, `/claims/${params.id}`);
  },
};
