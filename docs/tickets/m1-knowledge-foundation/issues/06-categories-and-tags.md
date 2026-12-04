# 06: Categories and Tags

Status: ready-for-agent
Blocked by: 04

Spec: [M1 spec](../spec.md) stories 61, 64, 65; P17; [UX spec](../../../UX_SPEC.md) §3.6, §3.10.

## What to build

Each new account starts with the default Categories. A user can rename, add and delete Categories, choose a Discovery's Category, and add or remove its Tags. Deleting a Category moves its Discoveries to Uncategorized.

## Acceptance criteria

- [ ] New accounts get: Sleep, Nutrition, Exercise, Mental health, Productivity, Relationships, Money, Learning, Uncategorized. Existing accounts from earlier tickets get them through the migration.
- [ ] New Discoveries are in Uncategorized until changed.
- [ ] Category names are unique per user; Uncategorized cannot be renamed or deleted.
- [ ] Deleting a Category, after the confirmation showing how many Discoveries move, moves them to Uncategorized.
- [ ] Tags are trimmed, lower-cased and de-duplicated; a Discovery can have any number.
- [ ] The Library shows each Discovery's Category.
- [ ] Tests cover the rules above and isolation between users.
