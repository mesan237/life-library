# 06: Categories and Tags

Status: ready-for-agent
Blocked by: 04

Spec: [M1 spec](../spec.md) stories 61, 64, 65; P17; [UX spec](../../../UX_SPEC.md) §3.6, §3.10.

## What to build

Each new account starts with the default Categories. A user can rename, add and delete Categories, choose a Discovery's Category, and add or remove its Tags. Deleting a Category moves its Discoveries to Uncategorized.

## Acceptance criteria

- [x] New accounts get: Sleep, Nutrition, Exercise, Mental health, Productivity, Relationships, Money, Learning, Uncategorized. Existing accounts from earlier tickets get them through the migration.
- [x] New Discoveries are in Uncategorized until changed.
- [x] Category names are unique per user; Uncategorized cannot be renamed or deleted.
- [x] Deleting a Category, after the confirmation showing how many Discoveries move, moves them to Uncategorized.
- [x] Tags are trimmed, lower-cased and de-duplicated; a Discovery can have any number.
- [x] The Library shows each Discovery's Category.
- [x] Tests cover the rules above and isolation between users.

## Comments

**2026-12-04, implementation notes**

- **"Uncategorized" is a real Category row**, flagged `is_uncategorized` (one per user, enforced by a partial unique index). The AI spec passes Categories as `{ id, name }` including Uncategorized, so it needs an id like the others. `discoveries.category_id` is required, and its foreign key includes `user_id`, so a Discovery can only point at its owner's Category.
- **Defaults come from a database trigger** on `users`, so they are created in the same transaction as the account, whichever path creates it (Better Auth sign-up, tests, scripts). Migration 0003 also back-fills accounts created earlier and files their Discoveries under Uncategorized; a test applies migrations 0000–0002, inserts an old account, then applies 0003 to check this.
- **Category names** are trimmed, inner spaces collapsed, at most 50 characters, and unique per user ignoring case (a unique index on `lower(name)`), so "uncategorized" can't be added either. The list is alphabetical with Uncategorized last, rather than the order the defaults are listed in.
- **Deleting a Category** moves its Discoveries to Uncategorized and deletes it in one transaction. The confirmation page shows how many Discoveries move.
- **Tags** are Unicode-normalised (NFC, so "é" typed either way is one Tag), trimmed, spaces collapsed, lower-cased, at most 50 characters, and unique per user. The input accepts several Tags separated by commas. Tags are shared across a user's Discoveries (`tags` + `discovery_tags`); a Tag no longer on any Discovery stays in the table but is not listed by `listTags`.
- **Verified end to end** on the production build with curl: a new account through sign-up gets the defaults, a new Discovery shows Uncategorized in the Library, add (duplicate refused), Uncategorized rename and delete refused with a message, choose a Category, add and remove Tags, delete confirmation with count, and a second user getting 404 or "no longer exists" on the first user's Discovery and Categories. Not verified in a real browser.
