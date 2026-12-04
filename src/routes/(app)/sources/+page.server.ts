import { getApp, requireUser } from "#lib/server/app.ts";
import { listSources } from "#lib/server/library/index.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  return { sources: await listSources({ db }, user.id) };
};
