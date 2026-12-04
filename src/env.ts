// Environment variables, validated when the app starts (SvelteKit 3: read them from $app/env/private).
import { defineEnvVars } from "@sveltejs/kit/env";
import * as z from "zod";

export const variables = defineEnvVars({
  DATABASE_URL: {
    description:
      "postgres://… in production; pglite:<folder> for local development without Postgres",
    schema: z
      .string()
      .regex(/^(postgres(ql)?:\/\/|pglite:)/, "must start with postgres:// or pglite:"),
  },
  BETTER_AUTH_SECRET: {
    description: "Random secret used to sign sessions; at least 32 characters",
    schema: z.string().min(32),
  },
  BETTER_AUTH_URL: {
    description: "Public origin of the app, e.g. https://example.com",
    schema: z.url(),
  },
});
