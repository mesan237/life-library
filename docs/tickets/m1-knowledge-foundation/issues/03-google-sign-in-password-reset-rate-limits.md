# 03: Google sign-in, password reset and rate limits

Status: ready-for-agent
Blocked by: 02

Spec: [M1 spec](../spec.md) stories 2, 5; Privacy and security; [UX spec](../../../UX_SPEC.md) §3.1–3.2.

## What to build

An invited person can sign up with Google instead of a password, after entering their invitation code. A user who forgot their password can reset it by email. Sign-in and reset are protected from brute force.

## Acceptance criteria

- [ ] "Continue with Google" asks for the invitation code first; Google sign-up without a valid unused code is refused with the invitation-only message.
- [ ] A returning Google user signs in without a code.
- [ ] A Mailer port exists with a Resend adapter and a fake that records sent mail.
- [ ] Password reset sends a link valid for 1 hour; the confirmation message is the same whether or not the email has an account.
- [ ] A used or expired reset link is refused.
- [ ] Repeated sign-in or reset attempts are throttled with "Too many attempts. Try again in a few minutes."
- [ ] Tests cover reset end to end through the Mailer fake, link expiry via the Clock fake, and throttling.
