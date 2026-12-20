#!/usr/bin/env bash
set -euo pipefail

# Inicializa o Via_texto pela primeira vez na VPS Hostinger com HTTPS (Let's Encrypt).
# Uso: bash deploy/hostinger/init-ssl.sh

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env ]]; then
  echo "Erro: arquivo .env nao encontrado. Copie .env.example para .env e preencha os segredos."
  exit 1
fi

# Carrega variaveis necessarias sem executar texto arbitrario
DOMAIN="$(grep -E '^PUBLIC_APP_DOMAIN=' .env | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | xargs || true)"
EMAIL="$(grep -E '^CERTBOT_EMAIL=' .env | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | xargs || true)"
DOMAIN="${DOMAIN:-viatexto.app.br}"
EMAIL="${EMAIL:-joescarlos.02@gmail.com}"

echo "==> Preparando diretorios para Certbot e backups..."
mkdir -p certbot/www certbot/conf backups

# Usa configuracao HTTP temporaria para subir o Nginx sem certificado existente
cp nginx/conf.d/viatexto.conf /tmp/viatexto.conf.ssl.bak
cp nginx/bootstrap/viatexto-http.conf nginx/conf.d/viatexto.conf

cleanup_on_error() {
  if [[ -f /tmp/viatexto.conf.ssl.bak ]]; then
    cp /tmp/viatexto.conf.ssl.bak nginx/conf.d/viatexto.conf
    rm -f /tmp/viatexto.conf.ssl.bak
  fi
}
trap cleanup_on_error ERR

echo "==> Construindo e iniciando PostgreSQL, App e Nginx (HTTP temporario)..."
docker compose up -d --build postgres app nginx

echo "==> Aguardando banco PostgreSQL e sincronizando tabelas (Drizzle Kit)..."
docker compose exec -T app npx drizzle-kit push --config=src/db/drizzle.config.ts --force

echo "==> Solicitando certificado SSL gratuito da Let's Encrypt para ${DOMAIN} e www.${DOMAIN}..."
docker compose run --rm --entrypoint "" certbot certbot certonly \
  --webroot \
  --webroot-path=/var/www/certbot \
  --email "$EMAIL" \
  --agree-tos \
  --no-eff-email \
  -d "$DOMAIN" \
  -d "www.${DOMAIN}"

echo "==> Ativando configuracao HTTPS definitiva no Nginx..."
cp /tmp/viatexto.conf.ssl.bak nginx/conf.d/viatexto.conf
rm -f /tmp/viatexto.conf.ssl.bak
trap - ERR

docker compose exec -T nginx nginx -t
docker compose exec -T nginx nginx -s reload

echo "==> Iniciando renovacao automatica SSL (Certbot)..."
docker compose up -d certbot

echo "==> Verificando saude da aplicacao..."
sleep 3
curl -fsS "https://${DOMAIN}/api/health" && echo ""
echo "Pronto! Via_texto ativo com HTTPS e WebSockets em https://${DOMAIN}"
