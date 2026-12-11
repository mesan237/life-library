// Wording for the sign-in, sign-up and reset pages (UX spec §3.1–3.2, ticket 03).
import type { SignUpFailure } from "./account";

export const THROTTLED_MESSAGE = "Too many attempts. Try again in a few minutes.";

export const SIGN_UP_MESSAGES: Record<SignUpFailure, string> = {
  invitation_invalid:
    "Life Library is in a private beta, open by invitation only. Check your code or ask the person who invited you.",
  invitation_used: "This invitation has already been used.",
  email_taken: "An account with this email already exists.",
  email_invalid: "Enter a valid email address.",
  password_too_short: "Use at least 10 characters for your password.",
  disclosure_required: "Please confirm that you understand how your content is processed.",
};

const GOOGLE_FAILED = "Signing in with Google didn't work. Try again.";
const EMAIL_HAS_PASSWORD =
  "An account with this email already exists. Sign in with your email and password.";

/**
 * Better Auth sends the browser back from Google with `?error=<code>`: the
 * codes raised by the sign-up hooks (./account/auth.ts) or its own.
 */
export function googleErrorMessage(
  code: string | null,
  page: "sign-in" | "sign-up"
): string | null {
  if (!code) return null;
  switch (code) {
    case "INVITATION_INVALID":
      return SIGN_UP_MESSAGES.invitation_invalid;
    case "INVITATION_USED":
      return SIGN_UP_MESSAGES.invitation_used;
    case "DISCLOSURE_REQUIRED":
      return SIGN_UP_MESSAGES.disclosure_required;
    case "signup_disabled":
      return page === "sign-in"
        ? "There's no Life Library account for this Google account. Sign up with your invitation code first."
        : GOOGLE_FAILED;
    case "account_not_linked":
      return EMAIL_HAS_PASSWORD;
    case "access_denied":
      return null; // The person cancelled on Google's page.
    default:
      return GOOGLE_FAILED;
  }
}

/** The client's IP address for throttling, or null when the platform can't tell. */
export function clientIp(event: { getClientAddress(): string }): string | null {
  try {
    return event.getClientAddress();
  } catch {
    return null;
  }
}
