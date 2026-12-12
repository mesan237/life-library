import { getApp, requireUser } from "#lib/server/app.ts";
import { listPractices } from "#lib/server/practice/index.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  return {
    sections: await listPractices({ db }, user.id),
    deleted: url.searchParams.has("deleted"),
  };
};
