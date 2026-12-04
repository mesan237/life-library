// The web process's single database connection and auth instance, built from the environment.
import { getRequestEvent } from "$app/server";
import { BETTER_AUTH_SECRET, BETTER_AUTH_URL, DATABASE_URL } from "$app/env/private";
import { redirect } from "@sveltejs/kit";
import { sveltekitCookies } from "better-auth/svelte-kit";
import { createAuth, type Auth, type CurrentUser } from "./account";
import { systemClock, type Clock } from "./clock";
import { connectDatabase, type Database } from "./db";

type App = { db: Database; auth: Auth; clock: Clock };

let app: Promise<App> | undefined;

export function getApp(): Promise<App> {
  app ??= (async () => {
    const { db } = await connectDatabase(DATABASE_URL);
    const auth = createAuth({
      db,
      secret: BETTER_AUTH_SECRET,
      baseURL: BETTER_AUTH_URL,
      plugins: [sveltekitCookies(getRequestEvent)],
    });
    return { db, auth, clock: systemClock };
  })();
  return app;
}

/**
 * The signed-in user, or a redirect to sign-in. Call it in every load and action
 * that touches user data: page loads run alongside their layout's load, so the
 * (app) layout's redirect does not protect them.
 */
export function requireUser(locals: App.Locals): CurrentUser {
  if (!locals.user) redirect(303, "/sign-in");
  return locals.user;
}
