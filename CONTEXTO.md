# Provix — Contexto do projeto

**Caminho dev (srv-dev):** `/var/www/provix` em `170.233.123.26`  
**Caminho produção (VPS-APP):** `/var/www/provix` em `187.77.237.188` (vps-app-provix)  
**Stack:** NestJS (`:3001`), Next.js (`:3000`), Apache (`:80`/`:443`), MariaDB, PM2  
**Dominio producao:** https://app.provixisp.com.br  

Documentação detalhada dos módulos: pasta [`modulos/`](./modulos/)  
Relatório da sessão de correções (Jun/2026): [`modulos/relatorio-sessao-correcoes-jun-2026.md`](./modulos/relatorio-sessao-correcoes-jun-2026.md)

---

## Ambientes

| Item | Desenvolvimento (srv-dev) | Produção (VPS-APP) |
|------|---------------------------|---------------------|
| Host | `170.233.123.26` | `187.77.237.188` |
| Código | `/var/www/provix` | `/var/www/provix` |
| URL app | local / dev | https://app.provixisp.com.br |
| API (browser) | conforme `.env.local` | `https://app.provixisp.com.br/api` (via Apache) |
| Banco MariaDB | local ou remoto conforme `.env` | remoto em `187.77.238.94` (VPS-BANCO) |

---

## REGRAS DE DEPLOY (OBRIGATÓRIAS)

### Frontend — SEMPRE fazer:

1. `rm -rf .next` antes de buildar
2. `npm run build` (nunca apenas `pm2 restart`)
3. Após deploy, limpar cache do navegador (`Ctrl+Shift+R`)

### Backend — SEMPRE fazer:

1. `npm run build`
2. `pm2 restart provix-backend`

### Script de deploy (no servidor):

```bash
cd /var/www/provix
./deploy.sh frontend   # só frontend
./deploy.sh backend    # só backend
./deploy.sh all        # os dois
```

**Deploy em producao (VPS-APP):**

```bash
ssh root@187.77.237.188 "cd /var/www/provix && git pull origin main && ./deploy.sh frontend"
ssh root@187.77.237.188 "cd /var/www/provix && git pull origin main && ./deploy.sh backend"
ssh root@187.77.237.188 "cd /var/www/provix && git pull origin main && ./deploy.sh all"
```

### NEXT_PUBLIC_API_URL

- Valor correto em produção: `https://app.provixisp.com.br/api`
- Passa pelo Apache (HTTPS, porta 443) — **nunca** apontar para `:3001` diretamente no `.env.local` do frontend
- Alterar o `.env.local` → **rebuild obrigatório** (`./deploy.sh frontend`)
- Dev (`.env.local`): usar a mesma URL HTTPS para apontar ao servidor de producao quando necessario

### Por que isso importa:

- Sem `rm -rf .next`: Next.js serve build antigo → páginas 500 (`clientModules`, etc.)
- Sem limpar cache: navegador carrega chunks JS antigos → UI desatualizada (ex.: impressão OS)
- URL via `:3001`: bypass do Apache → falhas de rede/CORS em alguns clientes

### Sincronizacao rsync (srv-dev → VPS-APP)

Ver secao **DEPLOY EM PRODUCAO (rsync)** em `REGRAS.md`. Nunca copiar `.env` ou `.env.local` entre ambientes.

---

## Apache (produção — VPS-APP)

| Vhost | Arquivo | Acesso |
|-------|---------|--------|
| Dominio HTTPS | `/etc/apache2/sites-available/provixisp.conf` + `provixisp-le-ssl.conf` | https://app.provixisp.com.br |

- Referencia local do vhost do dominio: `infra/apache/provixisp.conf`
- SSL Let's Encrypt via certbot; renovacao automatica (`certbot.timer`)
- Proxy `/api` → backend `:3001`
- Proxy `/` → frontend `:3000`
- Headers anti-cache em páginas dinâmicas; cache longo em `/_next/static/` (arquivos com hash)

---

## PM2

| Processo | Porta |
|----------|-------|
| `provix-backend` | 3001 |
| `provix-frontend` | 3000 |
| `nfcom-service` | 5001 |

```bash
pm2 list
pm2 logs provix-backend --err --lines 20
pm2 logs provix-frontend --err --lines 20
```
