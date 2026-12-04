import { getApp, requireUser } from "#lib/server/app.ts";
import { listDiscoveries } from "#lib/server/library/index.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  const cursor = url.searchParams.get("cursor") ?? undefined;
  return { page: await listDiscoveries({ db }, user.id, { cursor }), isFirstPage: !cursor };
};
