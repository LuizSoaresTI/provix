# Provix — Contexto do projeto

**Caminho dev:** `/var/www/html/provix`  
**Caminho produção:** `/var/www/provix` em `45.169.83.155`  
**Stack:** NestJS (`:3001`), Next.js (`:3000`), Apache (`:80`), MariaDB, PM2  

Documentação detalhada dos módulos: pasta [`modulos/`](./modulos/)  
Relatório da sessão de correções (Jun/2026): [`modulos/relatorio-sessao-correcoes-jun-2026.md`](./modulos/relatorio-sessao-correcoes-jun-2026.md)

---

## Ambientes

| Item | Desenvolvimento | Produção |
|------|-----------------|----------|
| Código | `/var/www/html/provix` | `/var/www/provix` |
| URL app | local | http://45.169.83.155 |
| API (browser) | conforme `.env.local` | `http://45.169.83.155/api` (via Apache) |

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

**Do PC local (após enviar código com `scp`/`rsync`):**

```bash
ssh root@45.169.83.155 "cd /var/www/provix && ./deploy.sh frontend"
ssh root@45.169.83.155 "cd /var/www/provix && ./deploy.sh backend"
ssh root@45.169.83.155 "cd /var/www/provix && ./deploy.sh all"
```

### NEXT_PUBLIC_API_URL

- Valor correto em produção: `http://45.169.83.155/api`
- Passa pelo Apache (porta 80) — **nunca** apontar para `:3001` diretamente no `.env.local` do frontend
- Alterar o `.env.local` → **rebuild obrigatório** (`./deploy.sh frontend`)

### Por que isso importa:

- Sem `rm -rf .next`: Next.js serve build antigo → páginas 500 (`clientModules`, etc.)
- Sem limpar cache: navegador carrega chunks JS antigos → UI desatualizada (ex.: impressão OS)
- URL via `:3001`: bypass do Apache → falhas de rede/CORS em alguns clientes

### Deploy de arquivos (do PC dev)

```bash
# Exemplo — frontend
scp /var/www/html/provix/apps/frontend/src/caminho/arquivo.tsx \
  root@45.169.83.155:/var/www/provix/apps/frontend/src/caminho/

ssh root@45.169.83.155 "cd /var/www/provix && ./deploy.sh frontend"
```

**Não** rodar `scp` de dentro do servidor usando `/var/www/html/provix` (caminho inexistente lá).

---

## Apache (produção)

- Config: `/etc/apache2/sites-enabled/provix.conf`
- Proxy `/api` → backend `:3001`
- Proxy `/` → frontend `:3000`
- Headers anti-cache em páginas dinâmicas; cache longo em `/_next/static/` (arquivos com hash)

---

## PM2

| Processo | Porta |
|----------|-------|
| `provix-backend` | 3001 |
| `provix-frontend` | 3000 |

```bash
pm2 list
pm2 logs provix-backend --err --lines 20
pm2 logs provix-frontend --err --lines 20
```
