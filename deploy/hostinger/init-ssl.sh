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

# Lê variável do .env sem executar texto arbitrário e preservando caracteres especiais
get_env_var() {
  local key="$1"
  local val
  val="$(grep -E "^${key}=" .env | tail -n1 | cut -d'=' -f2- || true)"
  val="${val%$'\r'}"
  val="${val#"${val%%[![:space:]]*}"}"
  val="${val%"${val##*[![:space:]]}"}"
  if [[ "${#val}" -ge 2 ]]; then
    if [[ "$val" == \"*\" ]] || [[ "$val" == \'*\' ]]; then
      val="${val:1:${#val}-2}"
    fi
  fi
  printf '%s' "$val"
}

DOMAIN="$(get_env_var PUBLIC_APP_DOMAIN)"
DOMAIN="${DOMAIN:-viatexto.com}"
EMAIL="$(get_env_var CERTBOT_EMAIL)"
SQL_ADMIN_PASSWORD="$(get_env_var SQL_ADMIN_PASSWORD)"
SQL_PASSWORD="$(get_env_var SQL_PASSWORD)"
GEMINI_API_KEY="$(get_env_var GEMINI_API_KEY)"

MISSING_VARS=()
if [[ -z "$EMAIL" || "$EMAIL" == "seu-email@dominio.com" ]]; then
  MISSING_VARS+=("CERTBOT_EMAIL (defina um e-mail valido, sem usar o placeholder seu-email@dominio.com)")
fi
if [[ -z "$SQL_ADMIN_PASSWORD" ]]; then
  MISSING_VARS+=("SQL_ADMIN_PASSWORD")
fi
if [[ -z "$SQL_PASSWORD" ]]; then
  MISSING_VARS+=("SQL_PASSWORD")
fi
if [[ -z "$GEMINI_API_KEY" ]]; then
  MISSING_VARS+=("GEMINI_API_KEY")
fi

if [[ "${#MISSING_VARS[@]}" -gt 0 ]]; then
  echo "Erro: preencha as seguintes variaveis obrigatorias no arquivo .env antes de continuar:"
  for item in "${MISSING_VARS[@]}"; do
    echo "  - ${item}"
  done
  exit 1
fi

# Checagem previa de portas 80/443 (ex.: Apache/Webuzo ocupando as portas na VPS AlmaLinux)
if command -v ss >/dev/null 2>&1; then
  PORT_CONFLICT="$(ss -tlnp 2>/dev/null | grep -E ':(80|443)[[:space:]]' | grep -v 'docker-proxy' || true)"
  if [[ -n "$PORT_CONFLICT" ]]; then
    echo "Erro: as portas 80 ou 443 ja estao ocupadas por outro processo na VPS:"
    echo "$PORT_CONFLICT"
    echo ""
    echo "Se for o Apache do Webuzo (Hostinger AlmaLinux), pare-o com:"
    echo "  /usr/local/apps/apache2/bin/apachectl stop"
    exit 1
  fi
fi

# Checagem previa de DNS para evitar falhas e limite de tentativas na Let's Encrypt
if [[ "${SKIP_DNS_CHECK:-0}" != "1" ]]; then
  check_dns_a() {
    local host="$1"
    local ips=""
    if command -v getent >/dev/null 2>&1; then
      ips="$(getent ahostsv4 "$host" | awk '{print $1}' | sort -u | tr '\n' ' ' || true)"
    elif command -v dig >/dev/null 2>&1; then
      ips="$(dig +short A "$host" | grep -E '^[0-9.]+$' | sort -u | tr '\n' ' ' || true)"
    else
      echo "Aviso: 'getent' e 'dig' nao encontrados; pulando checagem previa de DNS para ${host}."
      return 0
    fi
    if [[ -z "$ips" ]]; then
      echo "Erro: DNS A ainda nao resolve para '${host}'. Aponte para o IP publico da VPS antes de rodar o Certbot (ou use SKIP_DNS_CHECK=1 para ignorar)."
      return 1
    fi
    echo "DNS OK: ${host} -> ${ips}"
  }

  echo "==> Verificando propagacao DNS para ${DOMAIN} e www.${DOMAIN}..."
  check_dns_a "$DOMAIN"
  check_dns_a "www.${DOMAIN}"
fi

echo "==> Preparando diretorios para Certbot e backups..."
mkdir -p certbot/www certbot/conf backups

# Usa configuracao HTTP temporaria para subir o Nginx sem certificado existente
cp nginx/conf.d/viatexto.conf /tmp/viatexto.conf.ssl.bak
cp nginx/bootstrap/viatexto-http.conf nginx/conf.d/viatexto.conf

cleanup_on_error() {
  local exit_code=$?
  trap - ERR INT TERM
  if [[ -f /tmp/viatexto.conf.ssl.bak ]]; then
    cp /tmp/viatexto.conf.ssl.bak nginx/conf.d/viatexto.conf
    rm -f /tmp/viatexto.conf.ssl.bak
  fi
  if [[ "$exit_code" -eq 0 ]]; then
    exit_code=1
  fi
  exit "$exit_code"
}
trap cleanup_on_error ERR INT TERM

echo "==> Construindo e iniciando PostgreSQL, App e Nginx (HTTP temporario)..."
docker compose up -d --build postgres app nginx

echo "==> Aguardando banco PostgreSQL e sincronizando tabelas (Drizzle Kit)..."
docker compose exec -T app ./node_modules/.bin/drizzle-kit push --config=src/db/drizzle.config.ts --force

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
trap - ERR INT TERM

docker compose exec -T nginx nginx -t
docker compose exec -T nginx nginx -s reload

echo "==> Iniciando renovacao automatica SSL (Certbot)..."
docker compose up -d certbot

echo "==> Verificando saude da aplicacao..."
sleep 3
curl -fsS "https://${DOMAIN}/api/health" && echo ""
echo "Pronto! Via_texto ativo com HTTPS e WebSockets em https://${DOMAIN}"
