#!/usr/bin/env bash
set -euo pipefail

# Restore verification script for HMS Health PostgreSQL dumps
# Usage: TARGET_DATABASE_URL="postgresql://..." ./restore-postgres.sh /path/to/hms_pg_YYYYMMDDTHHMMSSZ.dump

DUMP_FILE="${1:-}"
: "${DUMP_FILE:?Usage: restore-postgres.sh <dump-file>}"
: "${TARGET_DATABASE_URL:?TARGET_DATABASE_URL environment variable is required}"

if [ ! -f "$DUMP_FILE" ]; then
  echo "[restore] ERROR: Dump file not found: ${DUMP_FILE}" >&2
  exit 1
fi

echo "[restore] Restoring ${DUMP_FILE} into target database..."
pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --dbname="$TARGET_DATABASE_URL" \
  "$DUMP_FILE"

echo "[restore] Verifying core tables..."
psql "$TARGET_DATABASE_URL" -c "\dt"
echo "[restore] Restore completed. Run 'npm --workspace=@hms/backend run migrate:latest' against target DB if needed."
