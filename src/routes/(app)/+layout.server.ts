import { redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

// Every page in (app) needs a signed-in user; visitors go to sign-in.
export const load: LayoutServerLoad = ({ locals }) => {
  if (!locals.user) redirect(303, "/sign-in");
  if (locals.user.deletionScheduledFor) redirect(303, "/deletion");
  // The id lets the device's capture queue send each capture only to the account that made it.
  return { email: locals.user.email, userId: locals.user.id };
};
