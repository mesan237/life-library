// "Export my data" (ticket 21, UX spec §3.11): one JSON file with everything
// the signed-in user owns. An endpoint in (app) gets no layout load, so it
// checks the session itself.
import { exportUserData } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import { redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals }) => {
  if (!locals.user) redirect(303, "/sign-in");
  const { db, clock } = await getApp();
  const now = clock.now();
  const data = await exportUserData(db, locals.user.id, now);
  if (!data) redirect(303, "/sign-in");

  const day = now.toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="life-library-export-${day}.json"`,
      // Personal data: never kept by a browser or proxy cache.
      "Cache-Control": "no-store",
    },
  });
};
