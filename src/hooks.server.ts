import { building } from "$app/env";
import { getCurrentUser } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import type { Handle } from "@sveltejs/kit/hooks";
import { svelteKitHandler } from "better-auth/svelte-kit";

export const handle: Handle = async ({ event, resolve }) => {
  const { auth, db } = await getApp();
  event.locals.user = await getCurrentUser({ auth, db }, event.request.headers);
  return svelteKitHandler({ event, resolve, auth, building });
};
