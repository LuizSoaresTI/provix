# Modulo 5 — Atualizacao: PPPoE Mikrotik + Reativacao + Troca Credenciais

**Data:** 08/06/2026

## O que foi implementado

### Backend — Ativacao PPPoE (inactive → active)
- Metodo `activateFromInactive()` no `ContractsService`
- Cria ou habilita secret PPPoE via `MikrotikService.syncPppoeSecret(enable=true)`
- Derruba sessao ativa apos ativar para forcar reconexao
- Registra log em `activity_logs`
- Nao bloqueia ativacao se Mikrotik estiver offline (salva `mikrotik_sync_error`)
- Retorna `mikrotikWarning` na resposta da API

### Backend — Reativacao de contrato cancelado
- Metodo `restoreCancelledContract()` — status `cancelled` → `inactive`
- Reseta `mikrotik_synced = 0`
- Endpoint: `POST /api/isp/contracts/:id/reactivate`

### Backend — Troca login/senha PPPoE
- Metodo `updatePppoeCredentials()` no `ContractsService`
- Metodo `updatePppoeCredentials()` no `MikrotikService` — renomeia secret, atualiza senha, derruba sessao
- Endpoint: `PATCH /api/isp/contracts/:id/pppoe-credentials`

### Frontend
- Botao **Reativar Contrato** (verde) quando status = cancelado
- Componente `ContractPppoeCredentials` — Alterar Login / Alterar Senha na aba Servico
- Funcoes em `isp-api.ts`: `reactivateContract`, `updatePppoeCredentials`

## Arquivos modificados
- `apps/backend/src/isp/nas/mikrotik.service.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/backend/src/isp/contracts/contracts.controller.ts`
- `apps/frontend/src/lib/isp-api.ts`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`

## Arquivos criados
- `apps/frontend/src/components/contracts/ContractPppoeCredentials.tsx`

## Endpoints novos
- `POST /api/isp/contracts/:id/reactivate`
- `PATCH /api/isp/contracts/:id/pppoe-credentials`
