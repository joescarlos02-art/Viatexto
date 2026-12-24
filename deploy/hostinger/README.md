# Guia de Implantação do Via_texto em `viatexto.com` (VPS Hostinger AlmaLinux 9.9)

Este guia foi ajustado para a sua VPS **Hostinger (`177.7.62.120`, AlmaLinux 9.9, KVM 1)** rodando **Docker Compose**, **PostgreSQL 16 próprio**, **Nginx**, **SSL/HTTPS automático (Let's Encrypt)** e **WebSockets (`wss://`)** em **`viatexto.com`**.

---

## 1. Apontar DNS de `viatexto.com` na Hostinger

No painel da Hostinger → **Domínios → `viatexto.com` → Gerenciar → DNS / Nameservers**:

Crie (ou ajuste) **dois registros `A`** apontando para **`177.7.62.120`**:

- **Tipo:** `A` | **Nome:** `@` | **Valor:** `177.7.62.120` | **TTL:** `300`
- **Tipo:** `A` | **Nome:** `www` | **Valor:** `177.7.62.120` | **TTL:** `300`

*(Remova eventuais registros `A`, `AAAA` ou `CNAME` antigos conflitantes em `@` ou `www`.)*

---

## 2. Liberar as portas `80`/`443` e criar 2 GB de swap (VPS AlmaLinux 9.9)

Conecte via SSH (`ssh root@177.7.62.120`):

```bash
# 1) Cria 2 GB de swap (recomendado no plano KVM 1 para evitar falta de memoria no build)
if [[ ! -f /swapfile ]]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 2) Para o Apache do Webuzo (caso esteja ocupando as portas 80 e 443)
/usr/local/apps/apache2/bin/apachectl stop || true
ss -tlnp | grep -E ':(80|443)[[:space:]]' || echo "PORTAS_80_443_LIVRES"

# 3) Garante portas 80 e 443 liberadas no firewalld (se ativo)
if systemctl is-active --quiet firewalld; then
  firewall-cmd --permanent --add-service=http
  firewall-cmd --permanent --add-service=https
  firewall-cmd --reload
fi
```

---

## 3. Atualizar o projeto e configurar o `.env`

```bash
cd /var/www/Viatexto   # (ou /opt/viatexto, se clonar em pasta nova)
cp -n .env.example .env
nano .env
```

Preencha obrigatoriamente no `.env`:

- `APP_URL="https://viatexto.com"`
- `PUBLIC_APP_DOMAIN="viatexto.com"`
- `CERTBOT_EMAIL`: informe seu e-mail real (substituindo `seu-email@dominio.com`)
- `SQL_ADMIN_PASSWORD`: senha forte (`openssl rand -base64 24`) — *se o banco já estiver rodando, mantenha a senha atual!*
- `SQL_PASSWORD`: outra senha forte (`openssl rand -base64 24`) — *se o banco já estiver rodando, mantenha a senha atual!*
- `GEMINI_API_KEY`: sua chave da API Gemini (server-side apenas)
- `STRIPE_*` (opcional): chaves Stripe caso ative cobrança automática

---

## 4. Subir com HTTPS e WebSockets automáticos

```bash
chmod +x deploy/hostinger/*.sh
bash deploy/hostinger/init-ssl.sh
```

O script valida `.env`, checa se as portas `80`/`443` estão livres, confere a propagação DNS de `viatexto.com` e `www.viatexto.com`, sincroniza as tabelas via `./node_modules/.bin/drizzle-kit`, emite o certificado Let's Encrypt e ativa o HTTPS com renovação automática.

---

## 5. Checklist Pós-Implantação

1. **Firebase Authentication → Settings → Authorized domains**:
   - Adicione **`viatexto.com`** (obrigatório para Login Google e vinculação de pastas do Google Drive).
2. **Stripe (se ativo)**:
   - Atualize o webhook para `https://viatexto.com/api/billing/webhook/stripe`.
3. **Validação rápida**:
   - Acesse `https://viatexto.com/api/health` e confirme `{"ok":true,"database":"ok",...}`.
   - Entre na conta proprietária configurada no sistema e valide acesso ao `/admin`.
   - Abra um roteiro em duas abas diferentes e confirme a sincronização em tempo real (`wss://viatexto.com/ws/yjs`).

---

## 6. Backup Diário e Atualizações Futuras

Ative o backup diário no `crontab -e`:

```cron
0 3 * * * cd /var/www/Viatexto && bash deploy/hostinger/backup-db.sh >> /var/log/viatexto-backup.log 2>&1
```

Para publicar atualizações:

```bash
cd /var/www/Viatexto
git pull
chmod +x deploy/hostinger/*.sh
bash deploy/hostinger/deploy.sh
```
