# Modulo 80 — Unificar Cobranca Interna em gateway_configs (Parte 1/2 — Backend)

## Descricao

`gateway_configs` passa a ser a fonte primaria de resolucao da Cobranca Interna. O legado `internal_billing_config` permanece apenas como fallback de compatibilidade ate a Parte 2/2 (frontend).

## Diagnostico (resumo)

- Provedores que configuraram Cobranca Interna em **Contas Portadoras** (`gateway_configs`) nao eram reconhecidos por `hybrid-boleto.service.ts` e `getConfigured()`, que liam apenas `internal_billing_config`.
- Caso reportado: **hi-digital** com 2 contas internal em Portadores e `internal_billing_config` vazia.

## Parte A — Auditoria pre-correcao (producao, VPS-BANCO)

Provedores `active` / `trial` em 2026-07-06:

| slug | legacy_active | gateway_internal_active | categoria |
|------|---------------|-------------------------|-----------|
| bflink | 1 | 1 | OK_NOVO |
| hi-digital | 0 | 2 | OK_NOVO |
| lv-telecom | 0 | 0 | NENHUM |
| mkauth-import-test | 0 | 0 | NENHUM |
| superget | 1 | 1 | OK_NOVO |

**SO_LEGADO:** nenhum provedor.

**Backfill executado:** nenhum (nenhum caso SO_LEGADO).

**Confirmacao:** todo provedor com configuracao ativa ja possui linha em `gateway_configs` (quando aplicavel). Nenhum estado ambiguo.

Script reutilizavel: `apps/backend/scripts/migrations/audit_internal_billing_providers.js` (`--backfill` para migrar SO_LEGADO).

### Dev (srv-dev)

| slug | legacy_active | gateway_internal_active | categoria |
|------|---------------|-------------------------|-----------|
| bflink | 0 | 1* | OK_NOVO |
| superget_ref | 0 | 0 | NENHUM |

\* conta de teste inserida durante validacao local.

## Parte B — `hybrid-boleto.service.ts`

- Busca fatura + `payment_account_id` (fatura ou contrato).
- Resolucao via `InternalBillingService.resolveInternalConfig()`:
  1. `gateway_configs` por `payment_account_id`
  2. conta `is_default=1` e `active=1` tipo `internal`
  3. fallback legado `internal_billing_config`
- `generatePix` passa `accountId` resolvido.
- Mensagem de erro atualizada: **"Configure em Contas Portadoras"**.

## Parte C — `getConfigured()` em `gateways.service.ts`

Internal considerado configurado se existir linha ativa em `gateway_configs` (`gateway='internal' AND active=1`) **OU** legado ativo em `internal_billing_config`.

## Parte D — Testes (srv-dev + prod DB via script isolado, sem deploy)

| Teste | Resultado |
|-------|-----------|
| hi-digital `resolveInternalConfig(1)` | OK — pix_key da conta id=1 |
| hi-digital `getConfigured` | OK — inclui `internal` |
| hi-digital `hybrid.generate` contrato 5 | OK — invoice 1, QR gerado |
| superget regressao | OK — `internal` em getConfigured; resolve via gateway_configs |
| superget_ref fallback legado (dev) | OK — `legacy@test.dev` via `internal_billing_config` |
| bflink `GET /isp/gateways/configured` (dev API) | OK — `internal` presente |

## Arquivos alterados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/isp/gateways/internal/internal-billing.service.ts` | `resolveInternalConfig`, `getDefaultInternalGatewayConfig`, colunas opcionais |
| `apps/backend/src/isp/gateways/internal/hybrid-boleto.service.ts` | Resolucao unificada + mensagem |
| `apps/backend/src/isp/gateways/gateways.service.ts` | `getConfigured` internal |
| `apps/backend/scripts/migrations/audit_internal_billing_providers.js` | Auditoria + backfill SO_LEGADO |

## Pendente (Parte 2/2 — frontend)

- Remover card Cobranca Interna de `/configuracoes/gateway` e link para Portadores.
- Alinhar `getInternalConfig` / UI legada.

## Deploy

Nao executado nesta parte — deploy conjunto apos Parte 2/2.
