import { getApp, requireUser } from "#lib/server/app.ts";
import { getClaim } from "#lib/server/library/index.ts";
import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, params }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  const claim = await getClaim({ db }, user.id, params.id);
  if (!claim) error(404, "Claim not found");
  return { claim };
};
