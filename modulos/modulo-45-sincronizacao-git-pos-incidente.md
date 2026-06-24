# Modulo 45 — Sincronizacao Git pos-incidente (VPS-APP -> dev)

**Data:** 24/06/2026  
**Servidor dev:** `srv-dev` / `170.233.123.26` — projeto em `/var/www/provix`  
**Origem dos arquivos:** VPS-APP `187.77.237.188` (vps-app-provix)

---

## Contexto

A VPS-APP nao possui chave SSH para o GitHub. O codigo dos modulos 40-42 estava deployado em producao mas nao commitado. O modulo 43 (`status_changed_at`) existia apenas no servidor dev. Esta sincronizacao consolidou tudo no repositorio Git a partir do dev.

---

## Estado antes da sincronizacao

### Servidor dev (antes de copiar)

- **HEAD:** `19ee73ce8682b4584d8e1b6b663164a8135f812a` (2026-06-08)
- **Working tree:** centenas de arquivos modificados/untracked (nao apenas modulos 40-44)
- **Modulos 40-44:** ja presentes localmente como untracked/modified

### VPS-APP (origem)

- **v024, comodato, frontend:** presentes
- **v025, modulo 43:** ausentes (0 refs `status_changed_at` em `contracts.service.ts`)
- **modulos/*.md 40-44:** ausentes no filesystem da VPS

### Comparacao MD5 (VPS vs dev)

| Arquivo | Resultado |
|---------|-----------|
| `app.module.ts`, `contracts.controller.ts`, `contracts.module.ts` | Identicos |
| `v024`, comodato/*, frontend comodato/*, stock (mod 40) | Identicos |
| `contracts.service.ts`, `contract.entity.ts` | **Diferentes** — dev tem modulo 43 |

**Resolucao do conflito:** rsync da VPS **excluiu** `contracts.service.ts` e `contract.entity.ts`. Versao do **dev preservada** (contem `status_changed_at`).

---

## Arquivos copiados (rsync VPS-APP -> dev)

Rsync executado com exclusao de `contracts.service.ts` e `contract.entity.ts`. Todos os demais arquivos ja eram byte-a-byte identicos — copia de confirmacao, sem alteracao efetiva.

---

## Commit

| Item | Valor |
|------|-------|
| **Hash** | `ed4df105ed4fbde1e3806a020d0c829f93a9a7ca` |
| **Data** | 2026-06-24 18:14:41 -0300 |
| **Mensagem** | `feat: modulos 40-44 — comodato, status_changed_at e auditoria VPS-APP` |
| **Arquivos** | 31 |
| **Push** | **Falhou** — `git@github.com: Permission denied (publickey)` |

A chave `/root/.ssh/id_ed25519` (`servidor-dev`) nao esta autorizada no repositorio `LuizSoaresTI/provisx` no GitHub. `known_hosts` para github.com foi adicionado; falta registrar a deploy key.

---

## Lista exata de arquivos commitados

### Migrations
- `apps/backend/scripts/migrations/v024_termo_comodato_schema.js`
- `apps/backend/scripts/migrations/v025_contracts_status_changed_at.js`

### Backend — modulo 40 (stock schema)
- `apps/backend/src/isp/stock/comodato-template.entity.ts`
- `apps/backend/src/isp/stock/stock-product.entity.ts`
- `apps/backend/src/isp/stock/contract-stock-item.entity.ts`
- `apps/backend/src/isp/stock/dto/create-stock-product.dto.ts`
- `apps/backend/src/isp/stock/dto/update-stock-product.dto.ts`
- `apps/backend/src/isp/stock/stock-products.service.ts`
- `apps/backend/src/isp/stock/stock-movements.service.ts`

### Backend — modulo 41 (comodato)
- `apps/backend/src/isp/comodato/comodato.constants.ts`
- `apps/backend/src/isp/comodato/comodato.controller.ts`
- `apps/backend/src/isp/comodato/comodato.module.ts`
- `apps/backend/src/isp/comodato/comodato.service.ts`
- `apps/backend/src/isp/comodato/dto/update-comodato-template.dto.ts`

### Backend — modulos 41-43 (app + contracts)
- `apps/backend/src/app.module.ts`
- `apps/backend/src/isp/contracts/contract.entity.ts`
- `apps/backend/src/isp/contracts/contracts.controller.ts`
- `apps/backend/src/isp/contracts/contracts.module.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`

### Frontend — modulos 40 + 42
- `apps/frontend/src/lib/comodato-api.ts`
- `apps/frontend/src/lib/stock-api.ts`
- `apps/frontend/src/components/comodato/ComodatoVariablesHelper.tsx`
- `apps/frontend/src/components/stock/StockProductForm.tsx`
- `apps/frontend/src/app/(admin)/financeiro/contratos/comodato/page.tsx`
- `apps/frontend/src/app/(admin)/financeiro/contratos/page.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`

### Documentacao
- `modulos/modulo-40-termo-comodato-schema.md`
- `modulos/modulo-41-termo-comodato-backend.md`
- `modulos/modulo-42-termo-comodato-frontend.md`
- `modulos/modulo-43-contracts-status-changed-at.md`
- `modulos/modulo-44-correcao-incidente-vps-app.md`

---

## Arquivos explicitamente NAO commitados

- `.env`, `.env.local`
- `node_modules/`, `dist/`, `.next/`
- `certs/`, tarballs
- Demais ~380 arquivos modificados/untracked fora do escopo 40-44

Verificacao pos-`git add`: nenhum arquivo sensivel no stage.

---

## Proximo passo

Registrar a chave publica do servidor dev no GitHub:

```
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEPuWrWXPsIPaNN19hBcGSqBbGpvtkGDYnXXs21EBc3j servidor-dev
```

Depois: `git push origin main` em `/var/www/provix` no servidor dev.
