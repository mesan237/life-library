import { redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

// Every page in (app) needs a signed-in user; visitors go to sign-in.
export const load: LayoutServerLoad = ({ locals }) => {
  if (!locals.user) redirect(303, "/sign-in");
  return { email: locals.user.email };
};
