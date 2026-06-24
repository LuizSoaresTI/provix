# Modulo 44 — Correcao incidente VPS-APP (auditoria pos-srv-dev)

**Data:** 24/06/2026  
**Hosts:** VPS-APP `187.77.237.188` (vps-app-provix), VPS-BANCO `187.77.238.94` (provixisp-banco)

---

## Parte 1 — Diagnostico crash loop PM2

### Estado atual (verificado em 24/06/2026)

| Processo | Status | Uptime | Restarts | Observacao |
|----------|--------|--------|----------|------------|
| provix-backend | online | ~2h | **39** (estavel) | Contador nao aumentou em 30s+ de monitoramento |
| provix-frontend | online | ~103m | **22** (estavel) | Contador nao aumentou em 30s+ de monitoramento |
| nfcom-service | online | 4d | 1 | Normal |

**Conclusao:** nao ha crash loop ativo no momento da correcao. Os 39/22 restarts sao historicos (deploys + falhas passadas).

### Causas identificadas nos logs

1. **Backend — 22/06/2026 ~12:10** — `ECONNREFUSED` ao conectar ao banco (`TypeOrmModule Unable to connect to the database`). Causa provavel: indisponibilidade temporaria do VPS-BANCO ou rede no momento. **Hoje:** `DB_HOST=187.77.238.94` e `mysql SELECT 1` OK.

2. **Backend — 24/06/2026 ~15:59** — PDF: `libnss3.so: cannot open shared object file`. **Ja corrigido** com instalacao de `libnss3` no mesmo dia (dpkg log 15:59:31). Nao causa restart do processo — apenas erro 500 na requisicao.

3. **Backend — 24/06/2026 ~15:59** — `Unknown column 'cl.rg' in 'SELECT'`. Erro de runtime (schema/codigo desalinhado). **Nao derruba** o processo NestJS.

4. **Frontend** — `Failed to find Server Action "x"` / deployment mismatch. Erros de requisicao (cache/build antigo no cliente), **nao** crash do processo Next.js.

### Correcao aplicada na Parte 1

**Nenhuma.** Processos estaveis; causas historicas documentadas. Nao foi feito `pm2 restart` especulativo.

---

## Parte 2 — Sincronia Git

### Diagnostico SSH/GitHub

1. `github.com` **nao** estava em `~/.ssh/known_hosts` — adicionado via `ssh-keyscan github.com >> ~/.ssh/known_hosts`.
2. `git fetch origin` apos correcao do known_hosts:

```
git@github.com: Permission denied (publickey).
fatal: Could not read from remote repository.
```

3. **Causa:** nao existe chave SSH privada em `~/.ssh/id_*` na VPS-APP (apenas `authorized_keys` para entrada SSH).

### Acao tomada

**PARADO** conforme instrucao — nao foi gerada nem substituida chave SSH. **Nenhum commit nem push** realizado na VPS-APP.

### Arquivos que DEVEM ser commitados (modulos 40-43 e dependencias diretas)

**Untracked (novos):**
- `apps/backend/scripts/migrations/v024_termo_comodato_schema.js`
- `apps/backend/src/isp/comodato/` (modulo 41)
- `apps/frontend/src/app/(admin)/financeiro/contratos/comodato/` (modulo 42)
- `apps/frontend/src/components/comodato/`
- `apps/frontend/src/lib/comodato-api.ts`

**Nota:** `v025_contracts_status_changed_at.js` e alteracoes do modulo 43 **nao estao** na VPS-APP — permanecem apenas no repositorio dev local.

**Modified relevantes (entre ~90 arquivos M no total):**
- `apps/backend/src/app.module.ts` (registro ComodatoModule)
- `apps/backend/src/isp/contracts/contracts.controller.ts`, `contracts.module.ts`, `contracts.service.ts`
- `apps/frontend/.../contratos/[contractId]/page.tsx`, `financeiro/contratos/page.tsx`

Lista completa: `git status --porcelain` na VPS-APP retorna **415 linhas**.

### Arquivos que NUNCA devem ser commitados (aparecem como untracked)

- `apps/backend/.env`
- `apps/frontend/.env.local`
- `apps/backend/node_modules/`, `apps/frontend/node_modules/`
- `apps/backend/dist/`, `apps/frontend/.next/`
- `certs/`, tarballs `provix-*.tar.gz`

**Problema .gitignore:** `.env`, `node_modules`, `dist` e `.next` aparecem como `??` apesar de padroes no `.gitignore` — provavelmente porque nunca foram rastreados e o `.gitignore` na VPS pode estar incompleto vs. dev. Reportar como problema separado; nao commitar.

### Resultado Parte 2

| Item | Status |
|------|--------|
| git fetch | Falhou (sem chave SSH deploy) |
| commit | **Nao realizado** |
| push | **Nao realizado** |

**Proximo passo necessario:** configurar deploy key ou SSH key do GitHub na VPS-APP (acao manual dos arquitetos).

---

## Parte 3 — Microservico OLT Huawei

### Diagnostico

```
systemctl status provix-olt
→ Unit provix-olt.service could not be found.

journalctl -u provix-olt
→ No entries
```

- Diretorio `/var/www/provix/olt-service/` **nao existe** na VPS-APP.
- Nenhum unit file `*olt*` em `/etc/systemd/system/`.
- OLT no backend NestJS (`apps/backend/src/isp/olt/`) existe; microservico Python Flask porta 5000 **nao esta instalado** neste servidor.

### Acao tomada

**PARADO** — nao e seguro rodar `systemctl start` sem unit file nem codigo do servico. Nao foi alterada configuracao.

### Resultado Parte 3

| Item | Status |
|------|--------|
| provix-olt | **Unit inexistente** (nao apenas inactive) |
| start/enable | **Nao executado** |

**Proximo passo necessario:** implantar `olt-service/`, criar unit systemd `provix-olt.service` (espelhar padrao do `nfcom-service` no PM2 ou systemd) — decisao de arquitetura pendente.

---

## Resumo executivo

| Parte | Resultado |
|-------|-----------|
| 1 — Crash loop | **Estabilizado** — sem loop ativo; sem correcao aplicada |
| 2 — Git | **Parado** — known_hosts OK; falta chave SSH para GitHub |
| 3 — OLT | **Parado** — servico systemd nao existe na VPS-APP |
