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
  GOOGLE_CLIENT_ID: {
    description:
      'Google OAuth client id for "Continue with Google" (ticket 03). Without it and GOOGLE_CLIENT_SECRET, the Google buttons are hidden',
    schema: z.string().optional(),
  },
  GOOGLE_CLIENT_SECRET: {
    description: "Google OAuth client secret, with GOOGLE_CLIENT_ID",
    schema: z.string().optional(),
  },
  RESEND_API_KEY: {
    description:
      "Resend API key for password reset and deletion emails. Without it and MAIL_FROM, emails are not sent (only logged as mail.not_sent)",
    schema: z.string().optional(),
  },
  MAIL_FROM: {
    description:
      'Sender of those emails, on a domain verified in Resend, e.g. "Life Library <hello@example.com>"',
    schema: z.string().optional(),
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
  VAPID_PUBLIC_KEY: {
    description:
      "Web push (daily reminders, M2): the VAPID public key, served to browsers. Make a pair with: npx web-push generate-vapid-keys. Without the three VAPID variables, reminders are off",
    schema: z.string().optional(),
  },
  VAPID_PRIVATE_KEY: {
    description: "Web push: the VAPID private key, with VAPID_PUBLIC_KEY. A secret",
    schema: z.string().optional(),
  },
  VAPID_SUBJECT: {
    description:
      'Web push: how push services can reach the operator, "mailto:you@your-domain" or an https URL',
    schema: z.string().optional(),
  },
  EMBEDDINGS: {
    description:
      'Search by meaning, Related Discoveries and Ask My Library\'s search (M3, P56): "off" (the default; hosting costs stay as in M1–M2), "on" (the worker computes embeddings with the model built into the app, and needs 1 GB of memory), or "fake" (a stand-in for tests and Playwright)',
    schema: z.enum(["off", "on", "fake"]).optional(),
  },
  EMBEDDINGS_MODEL_DIR: {
    description:
      'Where the model files are, with EMBEDDINGS=on: the folder that holds "Xenova/multilingual-e5-small". Default "models", filled by npm run model:fetch',
    schema: z.string().optional(),
  },
  EMBEDDINGS_SECRET: {
    description:
      'Search by meaning with real Postgres: the secret the web app sends to the worker\'s embedding endpoint. A Fly secret, needed when EMBEDDINGS is "on"; without it, search uses words only',
    schema: z.string().min(32).optional(),
  },
  EMBEDDINGS_URL: {
    description:
      "The worker's embedding endpoint. Default on Fly: http://worker.process.<app>.internal:8081; elsewhere http://127.0.0.1:8081",
    schema: z.url().optional(),
  },
  TEST_CLOCK: {
    description:
      'End-to-end tests only: "1" lets POST /api/test/clock move the signed-in user\'s clock forward for Practices. Never set it in production',
    schema: z.enum(["1"]).optional(),
  },
});
