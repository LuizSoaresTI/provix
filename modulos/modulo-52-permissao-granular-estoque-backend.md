# Modulo 52 — Permissao granular Estoque (backend)

**Data:** 25/06/2026  
**Tipo:** Implementacao backend (prompt 1 de 2)  
**Status:** Implementado

---

## Objetivo

Aplicar permissao granular `view` / `create` / `edit` / `delete` nos endpoints do modulo de Estoque, embutindo `permissions` no JWT no login do provedor.

---

## O que foi implementado

### 1. Chave `stock` em `DEFAULT_PERMISSIONS`

Perfis `admin`, `attendant`, `technician` e `financial` receberam chave `stock` com CRUD conforme especificacao do co-arquiteto.

### 2. JWT com permissions

- `auth.service.ts`: SELECT inclui `permissions`; resolve via `resolveEffectivePermissions()` (mesma logica de merge do Modulo 10); adiciona `permissions` ao payload JWT.
- `jwt.strategy.ts`: repassa `permissions` em `req.user`.

### 3. `PermissionsGuard` + `@RequirePermission(module, action)`

Arquivo `apps/backend/src/auth/permissions.guard.ts`.

### 4. Enforcement nos endpoints

- 18 rotas em `apps/backend/src/isp/stock/*`
- `GET /api/isp/contracts/:id/estoque` em `contracts.controller.ts`
- `POST /api/estoque/movimentacoes/acao`: checagem manual por `action` (`baixar` = delete; demais = edit)

### 5. Tipos

`apps/backend/src/auth/permissions.types.ts` — inclui `stock: CrudModulePermissions`.

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/backend/src/auth/permissions.guard.ts` |
| `apps/backend/src/auth/permissions.types.ts` |
| `apps/backend/src/auth/stock-action-permissions.util.ts` |
| `modulos/modulo-52-permissao-granular-estoque-backend.md` |

## Arquivos modificados

| Arquivo |
|---------|
| `apps/backend/src/isp/users/users.service.ts` |
| `apps/backend/src/auth/auth.service.ts` |
| `apps/backend/src/auth/jwt.strategy.ts` |
| `apps/backend/src/auth/auth.module.ts` |
| `apps/backend/src/isp/stock/stock-products.controller.ts` |
| `apps/backend/src/isp/stock/stock-locations.controller.ts` |
| `apps/backend/src/isp/stock/stock-reports.controller.ts` |
| `apps/backend/src/isp/stock/stock-items.controller.ts` |
| `apps/backend/src/isp/stock/stock-movements.controller.ts` |
| `apps/backend/src/isp/stock/stock.module.ts` |
| `apps/backend/src/isp/contracts/contracts.controller.ts` |
| `apps/backend/src/isp/contracts/contracts.module.ts` |

---

## Observacoes

- Usuarios com `permissions = NULL` recebem defaults do perfil via `resolveEffectivePermissions` — admins em producao continuam com `stock` total.
- Permissoes no JWT so atualizam no proximo login (decisao de arquitetura).
- Frontend (sidebar, botoes) fora de escopo neste prompt.

---

## Deploy

```bash
cd /var/www/provix
./deploy.sh backend
```
