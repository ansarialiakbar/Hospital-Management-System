#!/usr/bin/env bash
set -euo pipefail

# Automated PostgreSQL backup script for HMS Health
# Usage: DATABASE_URL="postgresql://..." BACKUP_DIR="/var/backups/hms" RETENTION_DAYS=30 ./backup-postgres.sh

: "${DATABASE_URL:?DATABASE_URL environment variable is required}"
BACKUP_DIR="${BACKUP_DIR:-./backups/postgres}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/hms_pg_${TIMESTAMP}.dump"

mkdir -p "$BACKUP_DIR"

echo "[backup] Starting PostgreSQL backup -> ${OUT_FILE}"
pg_dump \
  --format=custom \
  --compress=9 \
  --no-owner \
  --no-privileges \
  --file="$OUT_FILE" \
  "$DATABASE_URL"

if [ ! -s "$OUT_FILE" ]; then
  echo "[backup] ERROR: Backup file is empty: ${OUT_FILE}" >&2
  exit 1
fi

echo "[backup] Pruning backups older than ${RETENTION_DAYS} days in ${BACKUP_DIR}"
find "$BACKUP_DIR" -type f -name 'hms_pg_*.dump' -mtime +"$RETENTION_DAYS" -delete

echo "[backup] Completed successfully: ${OUT_FILE}"
