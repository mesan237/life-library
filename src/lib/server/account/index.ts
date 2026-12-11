// Account module: invitations, sign-up, sign-in, sessions and user settings.
// Other modules use only what this file exports (ARCHITECTURE, principle 1).
import { randomUUID } from "node:crypto";
import { isAPIError } from "better-auth/api";
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db";
import { accountDeletions, invitations, users } from "../db/schema";
import { AUTH_ERROR, type Auth } from "./auth";
import { getDeletionSchedule } from "./deletion";
import { generateInvitationCode } from "./invitation-code";

export { createAuth, type Auth } from "./auth";
export { formatInvitationCode } from "./invitation-code";
export {
  cancelDeletion,
  DELETION_GRACE_DAYS,
  formatDeletionDate,
  getDeletionSchedule,
  purgeDueAccounts,
  scheduleDeletion,
  type DeletionDependencies,
} from "./deletion";
export {
  exportUserData,
  EXPORT_EXCLUDED_TABLES,
  EXPORT_FORMAT,
  EXPORT_FORMAT_VERSION,
  type UserExport,
} from "./export";

export type Language = "en" | "fr";

export type Settings = {
  aiEnabled: boolean;
  preferredLanguage: Language;
};

export type CurrentUser = Settings & {
  id: string;
  email: string;
  /** Set while the account is scheduled for deletion (ticket 22): only the deletion page is open. */
  deletionScheduledFor: Date | null;
};

export type SignUpInput = {
  invitationCode: string;
  email: string;
  password: string;
  acceptedDisclosure: boolean;
};

export type SignUpFailure =
  | "invitation_invalid"
  | "invitation_used"
  | "email_taken"
  | "email_invalid"
  | "password_too_short"
  | "disclosure_required";

/** `headers` carries the session cookie to send back to the browser. */
export type AuthResult<Failure extends string> =
  { ok: true; headers: Headers } | { ok: false; reason: Failure };

const signUpFailures: Record<string, SignUpFailure> = {
  [AUTH_ERROR.invitationInvalid]: "invitation_invalid",
  [AUTH_ERROR.invitationUsed]: "invitation_used",
  [AUTH_ERROR.disclosureRequired]: "disclosure_required",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "email_taken",
  USER_ALREADY_EXISTS: "email_taken",
  INVALID_EMAIL: "email_invalid",
  PASSWORD_TOO_SHORT: "password_too_short",
};

function errorCode(error: unknown): string | undefined {
  if (!isAPIError(error)) return undefined;
  const body: unknown = error.body;
  if (
    typeof body === "object" &&
    body !== null &&
    "code" in body &&
    typeof body.code === "string"
  ) {
    return body.code;
  }
  return undefined;
}

/** Creates `count` single-use invitation codes (canonical form). */
export async function createInvitations(db: Database, count: number): Promise<string[]> {
  const codes = Array.from({ length: count }, generateInvitationCode);
  await db.insert(invitations).values(codes.map((code) => ({ id: randomUUID(), code })));
  return codes;
}

export async function signUp(
  auth: Auth,
  input: SignUpInput,
  requestHeaders: Headers
): Promise<AuthResult<SignUpFailure>> {
  if (!input.acceptedDisclosure) return { ok: false, reason: "disclosure_required" };
  // Extra fields are read by the sign-up hooks in ./auth.
  const body = {
    name: "",
    email: input.email.trim(),
    password: input.password,
    invitationCode: input.invitationCode,
    acceptedDisclosure: true,
  };
  try {
    const { headers } = await auth.api.signUpEmail({
      body,
      headers: requestHeaders,
      returnHeaders: true,
    });
    return { ok: true, headers };
  } catch (error) {
    const reason = signUpFailures[errorCode(error) ?? ""];
    if (reason) return { ok: false, reason };
    throw error;
  }
}

export async function signIn(
  auth: Auth,
  input: { email: string; password: string },
  requestHeaders: Headers
): Promise<AuthResult<"invalid_credentials">> {
  try {
    const { headers } = await auth.api.signInEmail({
      body: { email: input.email.trim(), password: input.password },
      headers: requestHeaders,
      returnHeaders: true,
    });
    return { ok: true, headers };
  } catch (error) {
    if (isAPIError(error) && error.statusCode < 500)
      return { ok: false, reason: "invalid_credentials" };
    throw error;
  }
}

/** Ends the session identified by the request's cookie, on this device only. */
export async function signOut(auth: Auth, requestHeaders: Headers): Promise<Headers> {
  const { headers } = await auth.api.signOut({ headers: requestHeaders, returnHeaders: true });
  return headers;
}

/** The signed-in user for this request, or null. Every operation on user data starts here. */
export async function getCurrentUser(
  { auth, db }: { auth: Auth; db: Database },
  requestHeaders: Headers
): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const { user } = session;
  return {
    id: user.id,
    email: user.email,
    aiEnabled: user.aiEnabled,
    preferredLanguage: user.preferredLanguage === "fr" ? "fr" : "en",
    deletionScheduledFor: await getDeletionSchedule(db, user.id),
  };
}

/**
 * Settings of one user, for code that runs without a request (the worker).
 * `deletionScheduled`: no AI work runs for an account scheduled for deletion (ticket 22).
 */
export async function getSettings(
  db: Database,
  userId: string
): Promise<(Settings & { deletionScheduled: boolean }) | null> {
  const [row] = await db
    .select({
      aiEnabled: users.aiEnabled,
      preferredLanguage: users.preferredLanguage,
      deletionScheduledFor: accountDeletions.scheduledFor,
    })
    .from(users)
    .leftJoin(
      accountDeletions,
      and(eq(accountDeletions.userId, users.id), isNull(accountDeletions.cancelledAt))
    )
    .where(eq(users.id, userId));
  if (!row) return null;
  const { deletionScheduledFor, ...settings } = row;
  return { ...settings, deletionScheduled: deletionScheduledFor !== null };
}

/** Saves the user's settings (stories 8–10). Returns false if the user does not exist. */
export async function updateSettings(
  db: Database,
  userId: string,
  settings: Settings
): Promise<boolean> {
  const updated = await db
    .update(users)
    .set({ ...settings, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return updated.length > 0;
}
