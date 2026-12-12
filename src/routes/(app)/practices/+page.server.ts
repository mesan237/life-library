import { getApp, requireUser } from "#lib/server/app.ts";
import { listPractices, risksOf } from "#lib/server/practice/index.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  const sections = await listPractices({ db }, user.id);
  const risks = await risksOf({ db }, user.id, Object.values(sections).flat());
  return {
    sections,
    // Shown on rows when Elevated or High (UX spec §5.2, §7.2).
    risks: Object.fromEntries([...risks].map(([id, risk]) => [id, risk.level])),
    deleted: url.searchParams.has("deleted"),
  };
};
