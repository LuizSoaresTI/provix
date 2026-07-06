# Modulo 80 — Unificar Cobranca Interna em gateway_configs

## Descricao

`gateway_configs` e a fonte unica de verdade para Cobranca Interna. O legado `internal_billing_config` permanece apenas como fallback de compatibilidade no backend. A configuracao via card na tela Gateway foi removida; operadores usam **Contas Portadoras**.

## Diagnostico (resumo)

- Provedores que configuraram Cobranca Interna em **Contas Portadoras** nao eram reconhecidos por `hybrid-boleto.service.ts` e `getConfigured()`, que liam apenas `internal_billing_config`.
- Caso reportado: **hi-digital** com 2 contas internal em Portadores e `internal_billing_config` vazia.

## Parte 1/2 — Backend (commit `5eaa767`)

### Auditoria pre-correcao (producao)

| slug | legacy_active | gateway_internal_active | categoria |
|------|---------------|-------------------------|-----------|
| bflink | 1 | 1 | OK_NOVO |
| hi-digital | 0 | 2 | OK_NOVO |
| lv-telecom | 0 | 0 | NENHUM |
| mkauth-import-test | 0 | 0 | NENHUM |
| superget | 1 | 1 | OK_NOVO |

**SO_LEGADO:** nenhum. **Backfill:** nenhum.

### Alteracoes backend

- `internal-billing.service.ts`: `resolveInternalConfig`, `getDefaultInternalGatewayConfig`
- `hybrid-boleto.service.ts`: resolucao por `payment_account_id` / conta padrao / fallback legado
- `gateways.service.ts`: `getConfigured` considera `gateway_configs` internal ativo
- `audit_internal_billing_providers.js`: auditoria + backfill SO_LEGADO

## Parte 2/2 — Frontend + deploy

### Alteracoes frontend

| Arquivo | Alteracao |
|---------|-----------|
| `configuracoes/gateway/page.tsx` | Removido card configuravel Internal; card informativo com link para `/configuracoes/portadores` |
| `GatewayConfigModal.tsx` | Removido fluxo `internal` (modal so Efi/Asaas/Sicoob) |

### Portadores (sem mudanca)

`/configuracoes/portadores` ja lista e gerencia contas `internal` via `gateway_configs` (tipo no menu Nova conta).

### Testes srv-dev

| Teste | Resultado |
|-------|-----------|
| Build gateway sem `getInternalConfig` | OK |
| Link `/configuracoes/portadores` no bundle | OK |
| `GET /isp/gateways/configured` bflink | `internal` presente |
| `POST .../hybrid-boleto` bflink invoice 1 | OK — payload retornado |

### Deploy producao

- Commit frontend: `11bf4c7`
- `git pull origin main` + `./deploy.sh all` na VPS-APP (2026-07-06)
- Validacao pos-deploy:

| Teste | Resultado |
|-------|-----------|
| Bundle gateway contem "Contas Portadoras", sem `getInternalConfig` | OK |
| `GET /isp/gateways/configured` hi-digital | `internal` + 2 contas em `accounts_by_type` |
| `POST .../clients/5/billing/1/hybrid-boleto` hi-digital | HTTP 201, payload Bruno/700 MEGAS |
| Portadores DB hi-digital | contas id 1 e 2 `gateway=internal` ativas |

**Status: MODULO 80 EM PRODUCAO**

## Arquivos alterados (modulo completo)

| Arquivo |
|---------|
| `apps/backend/src/isp/gateways/internal/internal-billing.service.ts` |
| `apps/backend/src/isp/gateways/internal/hybrid-boleto.service.ts` |
| `apps/backend/src/isp/gateways/gateways.service.ts` |
| `apps/backend/scripts/migrations/audit_internal_billing_providers.js` |
| `apps/frontend/src/app/(admin)/configuracoes/gateway/page.tsx` |
| `apps/frontend/src/components/gateways/GatewayConfigModal.tsx` |

## Observacoes

- Endpoint legado `GET/POST /isp/gateways/internal/config` permanece no backend para compatibilidade; UI nao expoe mais.
- Teste isolado do modulo 80 em producao (pre-deploy) usou script Node no VPS-APP; diagnostico posterior confirmou que `hybrid.generate` na fatura hi-digital id=1 **nao alterou** `updated_at` (PIX ja existia desde ativacao do contrato).
