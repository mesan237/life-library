# Life Library is a hosted multi-user service

Life Library runs as one hosted service that members of the public sign up for, rather than a single-user tool, self-hosted open source, or a local-first app. Every stored record belongs to exactly one user, and every read and write is limited to that user's data, from the first table onward. M1 ships as an invitation-only private beta with no payments.

## Considered Options

- **Single-user private tool**: the original brief. Rejected once the goal became distribution to the general public.
- **Self-hosted open source**: users keep full control of their data, but non-technical users, who are the main audience, cannot run it.
- **Local-first with the user's own AI key**: strongest privacy, but syncing between devices is hard, and asking ordinary users for an API key is a barrier.

## Consequences

- Authentication, per-user data isolation, per-user AI quotas, data export, and account deletion are M1 requirements.
- The operator holds users' personal data, so privacy obligations apply (see PRODUCT.md, P10).
- Retrofitting user isolation later would mean touching every table and query, which is why it is fixed now.
