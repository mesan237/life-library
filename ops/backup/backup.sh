#!/usr/bin/env bash
# Nightly backup (ticket 23, docs/RUNBOOK.md): dumps DATABASE_URL, encrypts the
# dump for AGE_RECIPIENT and uploads it to the B2 bucket. The dump is uploaded
# under a .partial name and renamed only once every step has succeeded, so a
# failed run never leaves something that looks like a good backup.
# Logs are JSON lines with the file name and size only, never data.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is not set}"
: "${AGE_RECIPIENT:?AGE_RECIPIENT is not set}"
: "${B2_BUCKET:?B2_BUCKET is not set}"
: "${RCLONE_CONFIG_B2_ACCOUNT:?RCLONE_CONFIG_B2_ACCOUNT is not set}"
: "${RCLONE_CONFIG_B2_KEY:?RCLONE_CONFIG_B2_KEY is not set}"
export RCLONE_CONFIG_B2_TYPE=b2
export RCLONE_B2_HARD_DELETE=true

log() {
  printf '{"time":"%s","level":"%s","event":"%s"%s}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" "${3:-}"
}

name="life-library-$(date -u +%Y-%m-%dT%H%M%SZ).dump.age"
trap 'log error backup.failed ",\"name\":\"$name\",\"line\":$LINENO"' ERR

log info backup.started ",\"name\":\"$name\""
pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" \
  | age --encrypt --recipient "$AGE_RECIPIENT" \
  | rclone rcat "b2:$B2_BUCKET/$name.partial"
rclone moveto "b2:$B2_BUCKET/$name.partial" "b2:$B2_BUCKET/$name"
bytes="$(rclone size --json "b2:$B2_BUCKET/$name" | sed -E 's/.*"bytes":([0-9]+).*/\1/')"
log info backup.done ",\"name\":\"$name\",\"bytes\":$bytes"
