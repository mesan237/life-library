import { signOut } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import { redirect } from "@sveltejs/kit";
import type { Actions } from "./$types";

export const actions: Actions = {
  signOut: async ({ request }) => {
    const { auth } = await getApp();
    await signOut(auth, request.headers);
    redirect(303, "/sign-in");
  },
};
