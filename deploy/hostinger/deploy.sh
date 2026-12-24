#!/usr/bin/env bash
set -euo pipefail

# Atualiza o Via_texto em producao com backup automatico antes de aplicar mudancas.
# Uso: bash deploy/hostinger/deploy.sh

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env ]]; then
  echo "Erro: arquivo .env nao encontrado."
  exit 1
fi

echo "==> 1/5 Backup de seguranca do PostgreSQL antes da atualizacao..."
if docker compose ps --status running postgres | grep -q viatexto-postgres; then
  bash deploy/hostinger/backup-db.sh
else
  echo "PostgreSQL ainda nao esta em execucao; pulando backup previo."
fi

echo "==> 2/5 Reconstruindo imagem Docker da aplicacao..."
docker compose build app

echo "==> 3/5 Reiniciando servico app sem afetar o banco..."
docker compose up -d --remove-orphans app

echo "==> 4/5 Aplicando alteracoes de schema (se houver)..."
docker compose exec -T app ./node_modules/.bin/drizzle-kit push --config=src/db/drizzle.config.ts --force

echo "==> 5/5 Testando saude da API..."
for i in $(seq 1 15); do
  if docker compose exec -T app node -e "const http=require('http');http.get('http://127.0.0.1:3000/api/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1));"; then
    echo "Deploy concluido com sucesso!"
    exit 0
  fi
  sleep 2
done

echo "Atencao: /api/health nao respondeu 200 apos 30s. Verifique os logs com: docker compose logs --tail=80 app"
exit 1
