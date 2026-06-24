# Modulo 43 — contracts.status_changed_at

## Descricao

Coluna `status_changed_at` em `contracts`, gravada **somente** quando o status do contrato realmente muda (diferente de `updated_at`, que muda em qualquer edicao).

## O que foi implementado

### Migration v025

- Arquivo: `apps/backend/scripts/migrations/v025_contracts_status_changed_at.js`
- `ALTER TABLE contracts ADD COLUMN status_changed_at DATETIME NULL AFTER updated_at`
- Sem `ON UPDATE CURRENT_TIMESTAMP`
- Backfill: `UPDATE contracts SET status_changed_at = updated_at WHERE status_changed_at IS NULL`

### Entidade

- `apps/backend/src/isp/contracts/contract.entity.ts` — campo `status_changed_at` (mapeamento apenas, sem hooks)

### 7 pontos instrumentados em `contracts.service.ts`

1. `create()` — INSERT com `status_changed_at = NOW()`
2. `update()` — `status_changed_at = NOW()` apenas se `dto.status !== contract.status`
3. `suspendContract()` — `status_changed_at = NOW()`
4. `reactivateContract()` — `status_changed_at = NOW()`
5. `activateFromInactive()` — `status_changed_at = NOW()`
6. `restoreCancelledContract()` — `status_changed_at = NOW()`
7. `updateStatus()` fallback — `status_changed_at = NOW()` apenas se `status !== contract.status`

## Arquivos criados

- `apps/backend/scripts/migrations/v025_contracts_status_changed_at.js`
- `modulos/modulo-43-contracts-status-changed-at.md`

## Arquivos modificados

- `apps/backend/src/isp/contracts/contract.entity.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`

## Observacoes

- Scheduler de bloqueio usa `suspendContract()`, ja instrumentado.
- Webhooks de pagamento nao alteram status de contrato.
