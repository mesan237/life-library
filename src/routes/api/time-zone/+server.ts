// Stores the browser's time zone the first time it is seen (M2 spec decision 3).
// The page sends it once per device; the server keeps it only if the account has none.
//   204  stored, or nothing to do      400  not a time zone      401  signed out
import { detectTimeZone } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ locals, request }) => {
  if (!locals.user) return new Response(null, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const timeZone =
    typeof body === "object" && body !== null && "timeZone" in body ? body.timeZone : null;
  if (typeof timeZone !== "string") return new Response(null, { status: 400 });
  const { db } = await getApp();
  await detectTimeZone(db, locals.user.id, timeZone);
  return new Response(null, { status: 204 });
};
