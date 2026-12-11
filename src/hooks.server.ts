import { building } from "$app/env";
import { getCurrentUser } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import { log } from "#lib/server/log.ts";
import type { Handle, HandleServerError } from "@sveltejs/kit/hooks";
import { svelteKitHandler } from "better-auth/svelte-kit";

export const handle: Handle = async ({ event, resolve }) => {
  const { auth, db } = await getApp();
  event.locals.user = await getCurrentUser({ auth, db }, event.request.headers);
  return svelteKitHandler({ event, resolve, auth, building });
};

/**
 * Replaces SvelteKit's default, which prints the whole error: a failed query's
 * message carries its parameters, which can be a user's text. Only the error's
 * class and the route pattern are logged (ticket 23). The response keeps
 * SvelteKit's default status and message.
 */
export const handleError: HandleServerError = ({ kind, error, event }) => {
  if (kind !== "unknown") return;
  log.error("web.request_failed", {
    category: error instanceof Error ? error.name : "unknown",
    route: event.route.id,
  });
};
