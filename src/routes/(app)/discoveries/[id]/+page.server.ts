import { getApp, requireUser } from "#lib/server/app.ts";
import { getDiscovery } from "#lib/server/library/index.ts";
import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, params, url }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  const discovery = await getDiscovery({ db }, user.id, params.id);
  if (!discovery) error(404, "Discovery not found");
  return { discovery, justCaptured: url.searchParams.has("captured") };
};
