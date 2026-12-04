// The web process's single database connection and auth instance, built from the environment.
import { getRequestEvent } from "$app/server";
import { BETTER_AUTH_SECRET, BETTER_AUTH_URL, DATABASE_URL } from "$app/env/private";
import { sveltekitCookies } from "better-auth/svelte-kit";
import { createAuth, type Auth } from "./account";
import { connectDatabase, type Database } from "./db";

type App = { db: Database; auth: Auth };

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
    return { db, auth };
  })();
  return app;
}
