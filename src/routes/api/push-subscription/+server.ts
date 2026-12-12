// This device's web-push subscription for the daily reminder (M2 ticket 08).
// POST stores it ("Turn on reminders on this device"); DELETE removes it.
//   204  done      400  not a subscription      401  signed out      404  reminders not set up
import { getApp } from "#lib/server/app.ts";
import {
  deleteSubscription,
  readSubscription,
  saveSubscription,
} from "#lib/server/notifications/index.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ locals, request }) => {
  if (!locals.user) return new Response(null, { status: 401 });
  const app = await getApp();
  if (!app.vapidPublicKey) return new Response(null, { status: 404 });
  const subscription = readSubscription(await request.json().catch(() => null));
  if (!subscription) return new Response(null, { status: 400 });
  await saveSubscription({ db: app.db, clock: app.clock }, locals.user.id, subscription);
  return new Response(null, { status: 204 });
};

export const DELETE: RequestHandler = async ({ locals, request }) => {
  if (!locals.user) return new Response(null, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const endpoint =
    typeof body === "object" && body !== null && "endpoint" in body ? body.endpoint : null;
  if (typeof endpoint !== "string") return new Response(null, { status: 400 });
  const { db } = await getApp();
  await deleteSubscription({ db }, locals.user.id, endpoint);
  return new Response(null, { status: 204 });
};
