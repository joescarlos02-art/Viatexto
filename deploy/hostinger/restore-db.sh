#!/usr/bin/env bash
set -euo pipefail

# Restaura um backup (.sql.gz ou .sql) no PostgreSQL proprio da VPS Hostinger.
# Uso: bash deploy/hostinger/restore-db.sh backups/viatexto_viatexto_20261218_030000.sql.gz

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

DUMP_FILE="${1:-}"
if [[ -z "$DUMP_FILE" || ! -f "$DUMP_FILE" ]]; then
  echo "Uso: bash deploy/hostinger/restore-db.sh <caminho-do-arquivo.sql.gz>"
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "Erro: arquivo .env nao encontrado."
  exit 1
fi

DB_NAME="$(grep -E '^SQL_DB_NAME=' .env | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | xargs || true)"
DB_ADMIN="$(grep -E '^SQL_ADMIN_USER=' .env | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | xargs || true)"
DB_NAME="${DB_NAME:-viatexto}"
DB_ADMIN="${DB_ADMIN:-viatexto_admin}"

read -r -p "ATENCAO: isso substituira os dados atuais do banco '${DB_NAME}'. Digite 'RESTAURAR' para confirmar: " CONFIRM
if [[ "$CONFIRM" != "RESTAURAR" ]]; then
  echo "Operacao cancelada."
  exit 0
fi

echo "==> Restaurando ${DUMP_FILE}..."
if [[ "$DUMP_FILE" == *.gz ]]; then
  gunzip -c "$DUMP_FILE" | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DB_NAME"
else
  docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DB_NAME" < "$DUMP_FILE"
fi

echo "==> Garantindo permissoes do usuario da aplicacao..."
APP_USER="$(grep -E '^SQL_USER=' .env | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | xargs || true)"
APP_USER="${APP_USER:-viatexto_app}"
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DB_NAME" -v app_user="$APP_USER" <<'EOSQL'
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', :'app_user')\gexec
SELECT format('GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO %I', :'app_user')\gexec
EOSQL

echo "Restauracao concluida com sucesso! Reiniciando servico app..."
docker compose restart app
