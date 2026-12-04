import { APIError, betterAuth, getCurrentAdapter, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Database } from "../db";
import * as schema from "../db/schema";
import { normalizeInvitationCode } from "./invitation-code";

const DAY_SECONDS = 24 * 60 * 60;

/** Error codes the sign-up hooks raise; `signUp` maps them to user-facing reasons. */
export const AUTH_ERROR = {
  invitationInvalid: "INVITATION_INVALID",
  invitationUsed: "INVITATION_USED",
  disclosureRequired: "DISCLOSURE_REQUIRED",
} as const;

/** Registers the invitations table with Better Auth so hooks can use it inside the sign-up transaction. */
const invitationSchema = {
  id: "life-library-invitations",
  schema: {
    invitation: {
      fields: {
        code: { type: "string", required: true, unique: true },
        createdAt: { type: "date", required: true },
        usedAt: { type: "date", required: false },
        usedByUserId: {
          type: "string",
          required: false,
          references: { model: "user", field: "id" },
        },
      },
    },
  },
} satisfies BetterAuthPlugin;

export type AuthDependencies = {
  db: Database;
  secret: string;
  /** Public origin of the app, e.g. https://lifelibrary.app */
  baseURL: string;
  /** Extra plugins, such as SvelteKit cookie handling in the web app. */
  plugins?: BetterAuthPlugin[];
};

export function createAuth({ db, secret, baseURL, plugins = [] }: AuthDependencies) {
  return betterAuth({
    secret,
    baseURL,
    telemetry: { enabled: false },
    // Better Auth logs some events with the user's email; logs must not carry user content.
    logger: { level: "error" },
    database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true, transaction: true }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      autoSignIn: true,
    },
    session: {
      expiresIn: 30 * DAY_SECONDS,
      // Renew the 30 days at most once a day while the session is in use.
      updateAge: DAY_SECONDS,
    },
    user: {
      additionalFields: {
        aiEnabled: { type: "boolean", required: true, defaultValue: true, input: false },
        preferredLanguage: { type: "string", required: true, defaultValue: "en", input: false },
        disclosureAcceptedAt: {
          type: "date",
          required: true,
          defaultValue: () => new Date(),
          input: false,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Every account needs an unused invitation and the disclosure confirmed.
          // Runs inside the sign-up transaction, so a failed sign-up releases the code.
          before: async (user, ctx) => {
            const body: unknown = ctx?.body;
            const fields =
              typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
            if (fields["acceptedDisclosure"] !== true) {
              throw new APIError("BAD_REQUEST", {
                code: AUTH_ERROR.disclosureRequired,
                message: "The disclosure must be accepted",
              });
            }
            const rawCode = fields["invitationCode"];
            const code = typeof rawCode === "string" ? normalizeInvitationCode(rawCode) : "";
            if (!code || !ctx) {
              throw new APIError("FORBIDDEN", {
                code: AUTH_ERROR.invitationInvalid,
                message: "Invitation required",
              });
            }
            const adapter = await getCurrentAdapter(ctx.context.adapter);
            const claimed = await adapter.updateMany({
              model: "invitation",
              where: [
                { field: "code", value: code },
                { field: "usedAt", value: null },
              ],
              update: { usedAt: new Date() },
            });
            if (claimed === 0) {
              const existing = await adapter.findOne({
                model: "invitation",
                where: [{ field: "code", value: code }],
              });
              throw new APIError("FORBIDDEN", {
                code: existing ? AUTH_ERROR.invitationUsed : AUTH_ERROR.invitationInvalid,
                message: existing ? "Invitation already used" : "Invitation not found",
              });
            }
            return { data: { ...user, disclosureAcceptedAt: new Date() } };
          },
          after: async (user, ctx) => {
            const body: unknown = ctx?.body;
            const rawCode =
              typeof body === "object" && body !== null
                ? (body as Record<string, unknown>)["invitationCode"]
                : undefined;
            if (typeof rawCode !== "string" || !ctx) return;
            const adapter = await getCurrentAdapter(ctx.context.adapter);
            await adapter.updateMany({
              model: "invitation",
              where: [{ field: "code", value: normalizeInvitationCode(rawCode) }],
              update: { usedByUserId: user.id },
            });
          },
        },
      },
    },
    plugins: [invitationSchema, ...plugins],
  });
}

export type Auth = ReturnType<typeof createAuth>;
