#!/usr/bin/env bash
#
# Nightly logical backup of the MessApp database.
#
# Neon's instant restore only reaches back hours (Free) or days (paid), and it
# keeps everything inside Neon. Mess accounting is reconciled at month-end, so a
# bad entry usually surfaces weeks later -- past any Neon restore point. This
# script takes a pg_dump, proves it can actually be restored, and copies it to
# object storage you control.
#
# Run it locally exactly as CI runs it:
#
#   DATABASE_URL='postgresql://...' ./tools/backup-db.sh
#
# Environment:
#   DATABASE_URL          required. DIRECT (non-pooled) connection to dump.
#   BACKUP_DIR            where to write locally. Default: ./backups
#   VERIFY_DATABASE_URL   optional. A Postgres server to restore into as a check.
#                         A scratch database is created and dropped there.
#   R2_BUCKET             optional. Upload target; skipped when unset.
#   R2_ENDPOINT           e.g. https://<account-id>.r2.cloudflarestorage.com
#   AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY   credentials for R2.
#   R2_REGION             signing region. Default: auto (what R2 expects).
#
set -euo pipefail

fail() { echo "backup FAILED: $*" >&2; exit 1; }
note() { echo "==> $*"; }

[ -n "${DATABASE_URL:-}" ] || fail "DATABASE_URL is not set."

# pg_dump cannot run through a transaction-mode connection pooler: PgBouncer
# rejects the session-level work a dump needs, and a partial dump that still
# exits 0 is the worst possible outcome. Neon's pooled host carries '-pooler'.
case "$DATABASE_URL" in
  *-pooler.*) fail "DATABASE_URL points at Neon's pooled endpoint. Use the direct host (drop '-pooler') for dumps." ;;
esac

BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
DUMP="$BACKUP_DIR/messapp-$STAMP.sql"

note "Dumping to $DUMP"
# --no-owner/--no-acl so the dump restores into any role, not just neondb_owner.
pg_dump "$DATABASE_URL" --no-owner --no-acl --format=plain --file="$DUMP" \
  || fail "pg_dump exited non-zero."

gzip -9 -f "$DUMP"
ARCHIVE="$DUMP.gz"
SIZE=$(wc -c < "$ARCHIVE" | tr -d ' ')
note "Wrote $ARCHIVE ($SIZE bytes)"

# A backup job that silently uploads an empty file is worse than no backup at
# all, because it looks healthy on the dashboard.
[ "$SIZE" -gt 500 ] || fail "archive is only $SIZE bytes -- almost certainly empty."
gzip -t "$ARCHIVE" || fail "archive is not valid gzip."
zcat "$ARCHIVE" | grep -q 'CREATE TABLE public."Members"' \
  || fail "dump does not contain the Members table -- wrong database?"

# The only way to know a backup is good is to restore it.
if [ -n "${VERIFY_DATABASE_URL:-}" ]; then
  SCRATCH="messapp_verify_$$"
  note "Verifying by restoring into scratch database $SCRATCH"
  psql "$VERIFY_DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE \"$SCRATCH\";" \
    || fail "could not create scratch database."
  # Always drop the scratch database, even if the restore blows up.
  trap 'psql "$VERIFY_DATABASE_URL" -q -c "DROP DATABASE IF EXISTS \"'"$SCRATCH"'\";" >/dev/null 2>&1 || true' EXIT

  TARGET="${VERIFY_DATABASE_URL%/*}/$SCRATCH"
  zcat "$ARCHIVE" | psql "$TARGET" -v ON_ERROR_STOP=1 -q >/dev/null \
    || fail "restore into scratch database failed."

  COUNTS=$(psql "$TARGET" -t -A -F' ' -c \
    'SELECT (SELECT count(*) FROM "Members"), (SELECT count(*) FROM "Meals"), (SELECT count(*) FROM "Bazars");')
  set -- $COUNTS
  note "Restored row counts -- Members:$1 Meals:$2 Bazars:$3"
  [ "${1:-0}" -gt 0 ] || fail "restored database has no members; the dump is not usable."
  note "Restore verified."
else
  note "VERIFY_DATABASE_URL not set -- skipping restore check (not recommended)."
fi

if [ -n "${R2_BUCKET:-}" ]; then
  [ -n "${R2_ENDPOINT:-}" ] || fail "R2_BUCKET is set but R2_ENDPOINT is not."
  [ -n "${AWS_ACCESS_KEY_ID:-}" ] || fail "R2_BUCKET is set but AWS_ACCESS_KEY_ID is not."
  [ -n "${AWS_SECRET_ACCESS_KEY:-}" ] || fail "R2_BUCKET is set but AWS_SECRET_ACCESS_KEY is not."
  KEY="db/$(date -u +%Y)/$(date -u +%m)/messapp-$STAMP.sql.gz"
  note "Uploading to $R2_BUCKET/$KEY"
  # curl signs SigV4 itself, so this needs no AWS CLI and behaves the same on a
  # laptop as on a runner. Credentials go in via --config on stdin rather than
  # argv, so they never appear in the process list.
  printf 'user = "%s:%s"\n' "$AWS_ACCESS_KEY_ID" "$AWS_SECRET_ACCESS_KEY" \
    | curl --config - \
        --aws-sigv4 "aws:amz:${R2_REGION:-auto}:s3" \
        --upload-file "$ARCHIVE" \
        --header "Content-Type: application/gzip" \
        --fail-with-body --silent --show-error \
        "$R2_ENDPOINT/$R2_BUCKET/$KEY" \
    || fail "upload to R2 failed."
  note "Uploaded."
else
  note "R2_BUCKET not set -- keeping the archive locally only."
fi

note "Backup complete: $ARCHIVE"
