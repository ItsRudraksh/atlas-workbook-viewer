#!/usr/bin/env bash
# Atlas Platform V4 — Nightly PostgreSQL + Parquet Backup (14-day retention)
set -euo pipefail

BACKUP_ROOT="/var/lib/atlas/backups"
PARQUET_DIR="/var/lib/atlas/parquet"
RETENTION_DAYS=14
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DEST_DIR="${BACKUP_ROOT}/${STAMP}"

mkdir -p "${DEST_DIR}"
umask 077

# Load DB credentials from /etc/atlas/bootstrap.env if present
if [[ -f /etc/atlas/bootstrap.env ]]; then
  # shellcheck disable=SC1091
  source /etc/atlas/bootstrap.env
fi

PGHOST="${ATLAS_DB_HOST:-127.0.0.1}"
PGPORT="${ATLAS_DB_PORT:-5432}"
PGDATABASE="${ATLAS_DB_NAME:-atlas}"
PGUSER="${ATLAS_DB_USER:-atlas}"
export PGPASSWORD="${ATLAS_DB_PASSWORD:-}"

echo "[$(date -u +%FT%TZ)] Starting Atlas V4 backup -> ${DEST_DIR}"

# 1. PostgreSQL custom compressed dump
pg_dump \
  --host="${PGHOST}" \
  --port="${PGPORT}" \
  --username="${PGUSER}" \
  --format=custom \
  --compress=9 \
  --file="${DEST_DIR}/atlas-postgres.dump" \
  "${PGDATABASE}"

# 2. Columnar Parquet store archive
if [[ -d "${PARQUET_DIR}" ]] && [[ -n "$(ls -A "${PARQUET_DIR}" 2>/dev/null || true)" ]]; then
  tar -czf "${DEST_DIR}/atlas-parquet.tar.gz" -C /var/lib/atlas parquet
else
  echo "[$(date -u +%FT%TZ)] Parquet directory empty; skipping parquet archive."
fi

# 3. SHA-256 checksum manifest
(
  cd "${DEST_DIR}"
  sha256sum * > SHA256SUMS.txt
)

# 4. Enforce 14-day retention
find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d -mtime +"${RETENTION_DAYS}" -exec rm -rf {} +

echo "[$(date -u +%FT%TZ)] Atlas V4 backup completed successfully."
