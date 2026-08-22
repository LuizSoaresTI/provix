# Contratos — Nao cobrar / Nao suspender (skip_auto_billing)

**Data:** 22/08/2026  
**Ambito:** backend + frontend + banco.

## Descricao

Campo por contrato `skip_auto_billing` (inspirado na tag "Nao Suspende" do SGP). Quando ativo, o contrato nao entra em cobranca nem em suspensao automatica: cortesia, funcionarios ou parcerias.

Default `0` — contratos existentes e novos sem a flag continuam iguais.

## O que foi implementado

### Migration v062

- Arquivo: `apps/backend/scripts/migrations/v062_skip_auto_billing.js`
- Coluna: `contracts.skip_auto_billing` TINYINT(1) NOT NULL DEFAULT 0
- `create-schema.js` atualizado para novos provedores

### Backend — quatro pontos de bloqueio

1. `generateAutoBoletoIfConfigured` — return silencioso na ativacao
2. `generateBatch` — exclui da query de contratos `active`
3. `generateInvoice` — `BadRequestException` com mensagem clara (operador precisa saber por que nao gerou)
4. `processProviderBlocking` + `reblockContractIfStillOverdue` — nao suspende automaticamente

Suspensao **manual** pelo operador nao e bloqueada.

### Frontend

- Checkbox no `EditContractModal`: "Nao cobrar / Nao suspender este contrato"
- Badge na ficha do contrato quando a flag esta ativa

## Arquivos

**Criados:**
- `apps/backend/scripts/migrations/v062_skip_auto_billing.js`
- `modulos/atualizacao-skip-auto-billing.md`

**Modificados:**
- `apps/backend/scripts/migrations/lib/create-schema.js`
- `apps/backend/src/isp/contracts/contract.entity.ts`
- `apps/backend/src/isp/contracts/dto/create-contract.dto.ts`
- `apps/backend/src/isp/contracts/dto/update-contract.dto.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/backend/src/isp/invoices/invoices.service.ts`
- `apps/backend/src/isp/scheduler/billing-scheduler.service.ts`
- `apps/backend/src/isp/payment-promises/payment-promises.service.ts`
- `apps/frontend/src/components/contracts/EditContractModal.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`
- `apps/frontend/src/components/layout/ChangelogModal.tsx`
- `apps/frontend/src/data/operation-manual.ts`

## Observacoes

- Geracao de carnê / troca de plano com INSERT direto em `invoices` nao passou por `generateInvoice`; se esses fluxos precisarem da mesma trava, tratar em prompt separado.
- Operador pode suspender o contrato manualmente mesmo com a flag ativa.
