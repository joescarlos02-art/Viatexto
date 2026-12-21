# Guia de Migração do Via_texto para VPS Hostinger

Este guia descreve o passo a passo completo para publicar o **Via_texto** em uma VPS Ubuntu da **Hostinger** com **Docker Compose**, **PostgreSQL 16 próprio**, **Nginx**, **SSL/HTTPS automático (Let's Encrypt)** e **WebSockets (`wss://`)** ativos em **`viatexto.app.br`**.

---

## 1. Requisitos Recomendados na Hostinger

- **Plano**: KVM 2 ou superior (2 vCPU, 8 GB RAM, SSD NVMe — confortável para Node.js + PostgreSQL + build Vite).
- **Sistema operacional**: Ubuntu 22.04 LTS ou 24.04 LTS.
- **DNS no painel Hostinger**:
  - Registro `A` para `@` (`viatexto.app.br`) → IP público da VPS
  - Registro `A` para `www` (`www.viatexto.app.br`) → IP público da VPS
  - Aguarde a propagação (confira com `ping viatexto.app.br` ou `dig +short viatexto.app.br`).

---

## 2. Preparação Inicial da VPS (via SSH)

Conecte via SSH e execute:

```bash
# Atualiza pacotes e instala Docker + plugin Compose
sudo apt update && sudo apt upgrade -y
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker "$USER"

# Configura firewall liberando apenas SSH, HTTP e HTTPS
# (PostgreSQL 5432 e porta interna 3000 ficam bloqueados para a internet)
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
```

Saia e entre novamente no SSH para aplicar o grupo `docker`.

---

## 3. Envio do Código e Configuração do `.env`

```bash
sudo mkdir -p /opt/viatexto
sudo chown -R "$USER":"$USER" /opt/viatexto
cd /opt/viatexto

# Clone seu repositório privado (ou envie os arquivos via rsync/SCP)
git clone <URL_DO_SEU_REPOSITORIO> .

# Crie o arquivo de ambiente de produção (nunca commite este arquivo)
cp .env.example .env
nano .env
```

Preencha obrigatoriamente no `.env`:

- `SQL_ADMIN_PASSWORD`: gere com `openssl rand -base64 24`
- `SQL_PASSWORD`: gere outra senha forte com `openssl rand -base64 24`
- `GEMINI_API_KEY`: sua chave da API Gemini (usada apenas no servidor)
- `CERTBOT_EMAIL`: informe seu e-mail real (substituindo o placeholder `seu-email@dominio.com`)
- `STRIPE_*` (opcional): preencha quando ativar cobrança automática cartão/Pix

---

## 4. Primeira Subida com SSL/HTTPS Automático

Com o DNS de `viatexto.app.br` e `www.viatexto.app.br` já apontando para o IP da VPS:

```bash
chmod +x deploy/hostinger/*.sh
bash deploy/hostinger/init-ssl.sh
```

Esse script faz automaticamente:
1. Sobe **PostgreSQL 16** (com usuário de aplicação restrito), **App Via_texto** e **Nginx**.
2. Sincroniza todas as tabelas no banco próprio via Drizzle Kit.
3. Emite o certificado SSL gratuito da Let's Encrypt para `viatexto.app.br` e `www.viatexto.app.br`.
4. Ativa o redirecionamento obrigatório para HTTPS e o suporte a WebSockets (`/ws/yjs` e `/ws/events`).
5. Liga o container `certbot` que renova o certificado automaticamente antes do vencimento.

---

## 5. Migrar Dados do Banco Atual (Opcional)

Se quiser trazer usuários, roteiros, comentários, versões e assinaturas do banco anterior:

1. Exporte um dump do banco atual:
   ```bash
   pg_dump "postgresql://USUARIO:SENHA@HOST_ANTIGO:5432/NOME_BANCO" --clean --if-exists | gzip > viatexto_migracao.sql.gz
   ```
2. Envie o arquivo para a VPS:
   ```bash
   scp viatexto_migracao.sql.gz usuario@IP_DA_VPS:/opt/viatexto/backups/
   ```
3. Restaure na VPS:
   ```bash
   cd /opt/viatexto
   bash deploy/hostinger/restore-db.sh backups/viatexto_migracao.sql.gz
   ```

> **Dica**: se migrar de outro banco, verifique após a restauração o total de usuários e roteiros:
> `docker compose exec postgres psql -U viatexto_admin -d viatexto -c "SELECT count(*) AS usuarios FROM users; SELECT count(*) AS roteiros FROM scripts;"`

---

## 6. Checklist Pós-Migração

1. **Firebase Authentication → Settings → Authorized domains**:
   - Confirme que `viatexto.app.br` está listado (necessário para Login Google e vinculação de pastas do Google Drive).
2. **Stripe (se ativo)**:
   - Atualize o endpoint de webhook para `https://viatexto.app.br/api/billing/webhook/stripe`.
3. **Teste rápido em produção**:
   - Acesse `https://viatexto.app.br/api/health` e confirme `{"ok":true,"database":"ok",...}`.
   - Entre na conta proprietária configurada no sistema e confirme acesso ao `/admin` com 2FA.
   - Abra um roteiro em duas abas diferentes e confirme a sincronização ao vivo (WebSocket `wss://viatexto.app.br/ws/yjs`).

---

## 7. Backup Diário Automático e Atualizações Futuras

Ative o backup diário no `crontab` da VPS (`crontab -e`):

```cron
0 3 * * * cd /opt/viatexto && bash deploy/hostinger/backup-db.sh >> /var/log/viatexto-backup.log 2>&1
```

Para publicar novas versões no futuro:

```bash
cd /opt/viatexto
git pull
chmod +x deploy/hostinger/*.sh
bash deploy/hostinger/deploy.sh
```

Comandos úteis de diagnóstico:

```bash
docker compose ps                     # status e healthchecks
docker compose logs -f --tail=100 app # logs da aplicação em tempo real
docker compose logs --tail=50 nginx   # logs do proxy reverso e SSL
```
