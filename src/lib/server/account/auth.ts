import { APIError, betterAuth, getCurrentAdapter, type BetterAuthPlugin } from "better-auth";
import { getOAuthState } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Database } from "../db";
import * as schema from "../db/schema";
import { logOnlyMailer, type Mailer } from "../mailer";
import { normalizeInvitationCode } from "./invitation-code";

const DAY_SECONDS = 24 * 60 * 60;

/** How long a password reset link works (UX spec §3.2). */
export const RESET_LINK_SECONDS = 60 * 60;

/** The address of the page a reset link opens. */
export function resetLink(baseURL: string, token: string): string {
  return `${baseURL.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`;
}

/**
 * Sign-up fields the hooks need: from the request body for password sign-up,
 * or, for Google, from the OAuth state that carried them through Google's
 * redirect (`additionalData`). Both are client input; the invitation code is
 * checked and claimed in the sign-up transaction either way.
 */
async function signUpFields(
  ctx: { path?: string; body?: unknown } | null | undefined
): Promise<Record<string, unknown>> {
  if (ctx?.path?.startsWith("/callback/")) {
    return (await getOAuthState()) ?? {};
  }
  const body = ctx?.body;
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
}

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
  /** Sends password reset emails. Default: sends nothing. */
  mailer?: Mailer;
  /** Google sign-in, when configured (ticket 03). */
  google?: { clientId: string; clientSecret: string } | undefined;
};

export function createAuth({
  db,
  secret,
  baseURL,
  plugins = [],
  mailer = logOnlyMailer,
  google,
}: AuthDependencies) {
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
      resetPasswordTokenExpiresIn: RESET_LINK_SECONDS,
      // A new password ends every session, including one an intruder may hold.
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        await mailer.send({
          kind: "password_reset",
          to: user.email,
          subject: "Reset your Life Library password",
          text: [
            "Someone asked to reset the password of your Life Library account. To choose a new password, open this link:",
            "",
            resetLink(baseURL, token),
            "",
            "This link works for 1 hour.",
            "",
            "If you didn't ask for this, ignore this email. Your password stays the same.",
          ].join("\n"),
        });
      },
    },
    socialProviders: google
      ? {
          google: {
            clientId: google.clientId,
            clientSecret: google.clientSecret,
            // Sign-up through Google only when the sign-up page asks for it,
            // with an invitation code; the sign-in page never creates accounts.
            disableImplicitSignUp: true,
            prompt: "select_account",
          },
        }
      : {},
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
            const fields = await signUpFields(ctx);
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
            const rawCode = (await signUpFields(ctx))["invitationCode"];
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
