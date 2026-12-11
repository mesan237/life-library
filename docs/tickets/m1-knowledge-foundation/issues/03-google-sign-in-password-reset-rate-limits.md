# 03: Google sign-in, password reset and rate limits

Status: ready-for-agent
Blocked by: 02

Spec: [M1 spec](../spec.md) stories 2, 5; Privacy and security; [UX spec](../../../UX_SPEC.md) §3.1–3.2.

## What to build

An invited person can sign up with Google instead of a password, after entering their invitation code. A user who forgot their password can reset it by email. Sign-in and reset are protected from brute force.

## Acceptance criteria

- [x] "Continue with Google" asks for the invitation code first; Google sign-up without a valid unused code is refused with the invitation-only message.
- [x] A returning Google user signs in without a code.
- [x] A Mailer port exists with a Resend adapter and a fake that records sent mail.
- [x] Password reset sends a link valid for 1 hour; the confirmation message is the same whether or not the email has an account.
- [x] A used or expired reset link is refused.
- [x] Repeated sign-in or reset attempts are throttled with "Too many attempts. Try again in a few minutes."
- [x] Tests cover reset end to end through the Mailer fake, link expiry via the Clock fake, and throttling. (Expiry moves Vitest's system time instead: Better Auth reads the system clock. Decision 4 below.)

## Comments

### 2026-12-11: built; real Google and Resend wait for the operator's accounts

Decisions (operator, 2026-12-11, "yes to all"):

1. **Google sign-up** uses the Sign-up form: invitation code plus "I understand". The code is checked before leaving for Google, travels through Google's redirect (Better Auth `additionalData`), and is claimed in the account-creation transaction, as for password sign-up. Implicit sign-up through Google is off (`disableImplicitSignUp`).
2. **Google sign-in** for returning users, without a code. An unknown Google account gets "There's no Life Library account for this Google account. Sign up with your invitation code first." (new wording).
3. **Same email: Google is not linked to an existing password account** until sign-up verifies email addresses (operator agreed 2026-12-11, replacing the first answer "link them"; reason below).
4. **Password reset** through Better Auth: `/forgot-password`, `/reset-password?token=…`, link valid 1 hour, single use, ends every session. Expiry is tested with Vitest's fake system time, because Better Auth reads the system clock rather than our Clock port.
5. **Throttling is ours**, in Postgres (`auth_attempts`, migration 0014), driven by the Clock: sign-in 5 failures per email or 20 per IP in 15 minutes; reset 3 requests per email or 10 per IP per hour. Better Auth's built-in limiter only covers its HTTP endpoints, and our forms call it from the server. Emails and IP addresses are stored as SHA-256 hashes; rows older than a day are pruned by the worker's sweep. Counting by email whether or not the account exists means throttling reveals nothing. On Fly the IP comes from `Fly-Client-IP` (`ADDRESS_HEADER` in `fly.toml`).
6. **Resend adapter**: one `fetch` call, no SDK. `RESEND_API_KEY` and `MAIL_FROM`; without them the log-only stand-in stays. An adapter never throws: a failed send is logged (`mail.send_failed` with the kind and status, never the address or text).
7. **Google is optional**: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; the buttons are hidden without them.
8. **Reset email**: plain text, "Reset your Life Library password", the link, "This link works for 1 hour.", "If you didn't ask for this, ignore this email."
9. **Tests**: Google through Better Auth's real start and callback with only Google's token endpoint faked; the ticket 22 purge now deletes the user's reset tokens (`verifications`), its open item.

**Why decision 3 changed.** Better Auth refuses to link Google to an existing account whose own email was never verified (`requireLocalEmailVerified`, on by default), and no password account is verified: there is no email verification. Linking anyway would allow a known takeover: someone with an invitation registers a password account under another person's email; when that person later uses "Continue with Google", Google is linked to the account whose password the attacker knows. So the default is kept: Google sign-in for such an email answers "An account with this email already exists. Sign in with your email and password." (tested). Linking can be turned on once sign-up verifies emails.

Also changed:

- Sign-in and sign-up now use named form actions (`?/signIn`, `?/create`, plus `?/google`): SvelteKit forbids a default action beside named ones.
- The auth pages' inputs use `defaultValue` instead of `value`: hydration was resetting `value={form?.…}` inputs and wiping what was typed (the ticket 20 follow-up), which made sign-up in e2e tests fail now and then. The server still renders the value. The same pattern remains on Capture, Categories, Discovery tags and Source edit, which may use progressive enhancement; it is left for a separate fix.
- The reset page sets `<meta name="referrer" content="same-origin">` so the token isn't sent to other sites. (`no-referrer` made the browser send `Origin: null` on the page's own form post, which SvelteKit refuses.)
- The secondary button style moved to `app.css`.
- Wording for sign-in, sign-up and reset is in `src/lib/server/auth-messages.ts`.
- Runbook: Resend domain and Google OAuth client setup, the new secrets, `mail.*` log events. `.env.example` documents the four new variables.

Tests: `password-reset.test.ts` (12: the reset flow, unknown email, expiry at 59 and 61 minutes, bad token and short password, malformed email, purge removes reset tokens, throttling per email, per IP, successes not counted, reset limits with and without an account, hashed keys and pruning), `google.test.ts` (8), `mailer.test.ts` (2), and Playwright `password-and-throttling.spec.ts` (4: the reset request's identical answer, a bad link, throttling in the browser, Google buttons hidden). 307 unit tests and 15 Playwright tests pass (Playwright repeated 5 times: 75 of 75). One full unit run had a single failure that didn't recur in 3 full runs and 10 runs of the account and mailer files; its name was lost when the session dropped.

Not verified: real Google sign-in and real Resend delivery, which need the operator's OAuth client and verified domain (runbook, "One-time setup").

