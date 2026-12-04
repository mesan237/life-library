import { signIn } from "#lib/server/account/index.ts";
import { getApp } from "#lib/server/app.ts";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions } from "./$types";

export const actions: Actions = {
  default: async ({ request }) => {
    const form = await request.formData();
    const email = form.get("email");
    const password = form.get("password");
    const input = {
      email: typeof email === "string" ? email : "",
      password: typeof password === "string" ? password : "",
    };

    const { auth } = await getApp();
    const result = await signIn(auth, input, request.headers);
    if (!result.ok) {
      return fail(400, { message: "Email or password is incorrect.", email: input.email });
    }
    redirect(303, "/library");
  },
};
