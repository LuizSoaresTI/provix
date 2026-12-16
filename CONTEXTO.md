# Provix — Contexto do projeto

**Caminho dev (srv-dev):** `/var/www/provix` em `170.233.123.26`  
**Caminho producao (app-k3s):** `/root/provix` em `2.25.197.150` (alias SSH `app-k3s`, namespace `provix-test`)  
**Repositorio:** https://github.com/LuizSoaresTI/provix (branch `main`)  
**Stack:** NestJS (`:3001`), Next.js (`:3000`), olt-service (`:5000`), nfcom-service (`:5001`), MariaDB via `10.10.10.1:4006`  
**Dominio producao:** https://app.provixisp.com.br  

Documentação detalhada dos módulos: pasta [`modulos/`](./modulos/)  
Relatório da sessão de correções (Jun/2026): [`modulos/relatorio-sessao-correcoes-jun-2026.md`](./modulos/relatorio-sessao-correcoes-jun-2026.md)

---

## Ambientes

| Item | Desenvolvimento (srv-dev) | Producao (app-k3s) |
|------|---------------------------|---------------------|
| Host | `170.233.123.26` | `2.25.197.150` |
| Codigo | `/var/www/provix` | `/root/provix` |
| URL app | local / dev | https://app.provixisp.com.br |
| API (browser) | `https://app.provixisp.com.br/api` | `https://app.provixisp.com.br/api` |
| Banco MariaDB | local, conforme `.env` | `10.10.10.1`, porta `4006` |
| Publicacao | PM2, `./deploy.sh` | imagens Docker no namespace `provix-test` |

---

## REGRAS DE DEPLOY (OBRIGATÓRIAS)

### Frontend — SEMPRE fazer:

1. `rm -rf .next` antes de buildar
2. `npm run build` (nunca apenas `pm2 restart`)
3. Após deploy, limpar cache do navegador (`Ctrl+Shift+R`)

### Backend — SEMPRE fazer:

1. `npm run build`
2. `pm2 restart provix-backend`

### Script de deploy no srv-dev (PM2 local, nao publica a producao):

```bash
cd /var/www/provix
./deploy.sh frontend   # so frontend
./deploy.sh backend    # so backend
./deploy.sh all        # os dois
```

**Deploy em producao (app-k3s):**

```bash
ssh app-k3s
cd /root/provix
git pull --ff-only origin main
# TAG = hash curto da main. Buildar so o que mudou.
docker build -t provix-backend:TAG apps/backend
docker build -t provix-frontend:TAG --build-arg NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api apps/frontend
docker build -t provix-olt-service:TAG olt-service
docker build -t provix-nfcom-service:TAG nfcom-service
docker save provix-backend:TAG | k3s ctr -n k8s.io images import -
docker save provix-frontend:TAG | k3s ctr -n k8s.io images import -
docker save provix-olt-service:TAG | k3s ctr -n k8s.io images import -
docker save provix-nfcom-service:TAG | k3s ctr -n k8s.io images import -
k3s kubectl -n provix-test set image deploy/backend backend=docker.io/library/provix-backend:TAG
k3s kubectl -n provix-test set image deploy/frontend frontend=docker.io/library/provix-frontend:TAG
k3s kubectl -n provix-test set image deploy/olt-service olt-service=docker.io/library/provix-olt-service:TAG
k3s kubectl -n provix-test set image deploy/nfcom-service nfcom-service=docker.io/library/provix-nfcom-service:TAG
```

### NEXT_PUBLIC_API_URL

- Valor correto em produção: `https://app.provixisp.com.br/api`
- No browser, a API e sempre `https://app.provixisp.com.br/api`. Nunca apontar para `:3001`, para IP ou para HTTP.
- No srv-dev, alterar o `.env.local` exige `./deploy.sh frontend`. No app-k3s, o valor entra no build da imagem pelo `--build-arg`.
- Dev (`.env.local`): usar a mesma URL HTTPS para apontar ao servidor de producao quando necessario

### Por que isso importa:

- Sem `rm -rf .next`: Next.js serve build antigo → páginas 500 (`clientModules`, etc.)
- Sem limpar cache: navegador carrega chunks JS antigos → UI desatualizada (ex.: impressão OS)
- URL via `:3001`: bypass do Apache → falhas de rede/CORS em alguns clientes

Nunca copiar `.env` ou `.env.local` entre ambientes. A producao nao recebe codigo por rsync.

---

## Entrada publica (producao — app-k3s)

O dominio https://app.provixisp.com.br entra pelo Ingress do namespace `provix-test`: `/api` vai para o backend e `/` vai para o frontend.

## Apache (srv-dev)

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
