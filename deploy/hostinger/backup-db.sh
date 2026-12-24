#!/usr/bin/env bash
set -euo pipefail

# Gera backup comprimido (.sql.gz) do PostgreSQL e remove arquivos mais antigos que RETENTION_DAYS.
# Sugestao cron diario (03:00):
#   0 3 * * * cd /var/www/Viatexto && bash deploy/hostinger/backup-db.sh >> /var/log/viatexto-backup.log 2>&1

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

if [[ ! -f .env ]]; then
  echo "Erro: arquivo .env nao encontrado."
  exit 1
fi

DB_NAME="$(grep -E '^SQL_DB_NAME=' .env | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | xargs || true)"
DB_ADMIN="$(grep -E '^SQL_ADMIN_USER=' .env | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | xargs || true)"
DB_NAME="${DB_NAME:-viatexto}"
DB_ADMIN="${DB_ADMIN:-viatexto_admin}"

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +'%Y%m%d_%H%M%S')"
OUT_FILE="${BACKUP_DIR}/viatexto_${DB_NAME}_${STAMP}.sql.gz"

trap 'rm -f "$OUT_FILE"' ERR
trap 'rm -f "$OUT_FILE"; exit 130' INT
trap 'rm -f "$OUT_FILE"; exit 143' TERM

echo "[$(date -u +'%Y-%m-%dT%H:%M:%SZ')] Gerando backup em ${OUT_FILE}..."
docker compose exec -T postgres pg_dump -U "$DB_ADMIN" -d "$DB_NAME" --clean --if-exists | gzip > "$OUT_FILE"

trap - ERR INT TERM

chmod 600 "$OUT_FILE"
find "$BACKUP_DIR" -type f -name 'viatexto_*.sql.gz' -mtime +"$RETENTION_DAYS" -delete

echo "[$(date -u +'%Y-%m-%dT%H:%M:%SZ')] Backup concluido ($(du -h "$OUT_FILE" | cut -f1))."
