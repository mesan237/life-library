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
  AI_MODEL: {
    description:
      "Model for every AI task as provider:model, e.g. google:gemini-2.5-flash-lite or anthropic:claude-haiku-5-5. fake:echo is a stand-in for local development (PGlite only). Needed by the web app only with a PGlite database, where it also runs the worker",
    schema: z.string().optional(),
  },
  GOOGLE_GENERATIVE_AI_API_KEY: {
    description: "Gemini API key (development), when AI_MODEL starts with google:",
    schema: z.string().optional(),
  },
  ANTHROPIC_API_KEY: {
    description: "Anthropic API key (beta), when AI_MODEL starts with anthropic:",
    schema: z.string().optional(),
  },
  OPENALEX_API_KEY: {
    description:
      "Optional OpenAlex key (free at openalex.org/settings/api): its own USD 1/day budget, about 1,000 searches. Without it, calls share USD 0.10/day per IP address",
    schema: z.string().optional(),
  },
  NCBI_API_KEY: {
    description:
      "Optional NCBI key for PubMed: 10 requests/s instead of 3. Free with an NCBI account",
    schema: z.string().optional(),
  },
  AI_USER_MONTHLY_BUDGET_USD: {
    description: "Each user's monthly AI budget in USD (P9). Default 1",
    schema: z.string().optional(),
  },
  AI_GLOBAL_MONTHLY_CAP_USD: {
    description:
      "The operator's monthly cap on all AI spending in USD, kept below the provider's own hard limit (P6). Default 8",
    schema: z.string().optional(),
  },
});
