#!/usr/bin/env bash
# Restores one backup into a database (docs/RUNBOOK.md, "Restore").
#   restore.sh <backup-name> <target-database-url> <age-identity-file>
# Run it in a temporary `fly console` Machine of the backup app. It refuses to
# restore over DATABASE_URL (the live database): restore into a new, empty
# database, check it, then point the app at it.
set -euo pipefail

if [ "$#" -ne 3 ]; then
  echo "Usage: restore.sh <backup-name> <target-database-url> <age-identity-file>" >&2
  echo "List backups with: rclone lsl b2:\$B2_BUCKET" >&2
  exit 2
fi
name="$1"
target="$2"
identity="$3"

: "${B2_BUCKET:?B2_BUCKET is not set}"
export RCLONE_CONFIG_B2_TYPE=b2
if [ "$target" = "${DATABASE_URL:-}" ]; then
  echo "Refusing to restore over DATABASE_URL, the live database. Use a new, empty database." >&2
  exit 2
fi

dump="$(mktemp /tmp/restore.XXXXXX.dump)"
trap 'rm -f "$dump"' EXIT

rclone cat "b2:$B2_BUCKET/$name" | age --decrypt --identity "$identity" > "$dump"
pg_restore --list "$dump" > /dev/null
pg_restore --no-owner --no-privileges --exit-on-error --single-transaction \
  --dbname "$target" "$dump"

echo "Restored $name. Row counts in the restored database:"
psql "$target" --no-psqlrc --quiet --tuple-only --command "
  select 'users', count(*) from users
  union all select 'captures', count(*) from captures
  union all select 'discoveries', count(*) from discoveries
  union all select 'claims', count(*) from claims
  union all select 'migrations', count(*) from drizzle.__drizzle_migrations"
