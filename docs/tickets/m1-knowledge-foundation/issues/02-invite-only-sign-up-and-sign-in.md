# 02: Invite-only sign-up and sign-in (email and password)

Status: ready-for-agent
Blocked by: 01

Spec: [M1 spec](../spec.md) stories 1, 3, 4, 6, 7, 76, 77; [UX spec](../../../UX_SPEC.md) §3.1–3.2.

## What to build

An invited person can create an account with email, password and an invitation code, sign in, stay signed in on their phone, and sign out. Before the account is created they see the AI disclosure panel and confirm it. The operator creates single-use invitation codes with a command-line script.

This ticket also establishes the pattern every later operation follows: each operation takes the acting user and scopes all reads and writes to that user.

## Acceptance criteria

- [ ] An operator script creates single-use invitation codes and prints them.
- [ ] Sign-up with a valid unused code, email and password (at least 10 characters) creates the account and its settings (AI on, preferred language English) and marks the code used.
- [ ] Missing, invalid and already-used codes show the UX spec's messages; an existing email shows "An account with this email already exists".
- [ ] The disclosure panel names the AI provider and the evidence APIs and links to a full "Services we use" page; the "I understand" checkbox is required.
- [ ] Sessions last 30 days and renew on use; sign-out ends the session on that device.
- [ ] Signed-out visitors are sent to sign-in from any signed-in page.
- [ ] The app shell has the navigation from UX spec §2 (Library, Capture, Search, Settings), with placeholder pages where later tickets fill them.
- [ ] Tests cover sign-up with each code state, and that one user's session cannot act as another user.
