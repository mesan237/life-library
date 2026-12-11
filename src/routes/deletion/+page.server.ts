// UX spec §3.2: signing in to an account scheduled for deletion leads here, and
// only here, until the user cancels or the account is purged (ticket 22).
import { cancelDeletion, signOut } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import { redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => {
  if (!locals.user) redirect(303, "/sign-in");
  if (!locals.user.deletionScheduledFor) redirect(303, "/library");
  return { scheduledFor: locals.user.deletionScheduledFor };
};

export const actions: Actions = {
  cancel: async ({ locals }) => {
    if (!locals.user) redirect(303, "/sign-in");
    const { db, clock } = await getApp();
    await cancelDeletion({ db, clock }, locals.user.id);
    redirect(303, "/library?deletion-cancelled");
  },
  signOut: async ({ request }) => {
    const { auth } = await getApp();
    await signOut(auth, request.headers);
    redirect(303, "/sign-in");
  },
};
