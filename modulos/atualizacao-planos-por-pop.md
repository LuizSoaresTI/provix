# Planos por POP — disponibilidade regional

**Data:** 22/08/2026  
**Ambito:** backend + frontend + banco + sync Mikrotik.

## Descricao

Vinculo N:N entre plano de servico e POP (`service_plan_pops`). Inspirado no SGP: um plano pode ficar disponivel so em um ou mais POPs.

**Compatibilidade:** plano **sem nenhum vinculo** continua disponivel em **todos** os POPs (cadastro de contrato, troca de plano e sync de perfil PPP no Mikrotik). A restricao so vale quando ha pelo menos uma linha em `service_plan_pops`.

## O que foi implementado

### Migration v063

- Arquivo: `apps/backend/scripts/migrations/v063_service_plan_pops.js`
- Tabela: `service_plan_pops` (UNIQUE `service_plan_id + pop_id`, FK CASCADE)
- `create-schema.js` atualizado para novos provedores

### Backend

- `GET /isp/service-plans/by-pop/:popId` — planos ativos com vinculo nesse POP **ou** sem nenhum vinculo
- Create/update de plano: `popIds` (array). Se vier no body (inclusive `[]`), sincroniza vinculos em transacao (DELETE + INSERT)
- `findOne` devolve `pop_ids`
- `NasService.syncPlans` (e sync na criacao do NAS): filtra pelo `pop_id` do NAS. NAS sem POP sincroniza todos os planos ativos

### Frontend

- `ServicePlanForm`: multi-select (checkboxes) **Disponivel nos POPs** (opcional)
- Novo Contrato e Novo Cliente: select de plano **desabilitado ate escolher o POP**; depois chama `GET /isp/service-plans/by-pop/:popId`
- `ChangePlanModal`: filtra pelo `pop_id` do contrato

### Comportamento sem POP selecionado (cadastro)

O select de plano fica desabilitado com o texto "Selecione um POP primeiro", no mesmo padrao do NAS. Evita escolher um plano que depois nao existiria no POP.

## Arquivos

**Criados:**
- `apps/backend/scripts/migrations/v063_service_plan_pops.js`
- `apps/backend/src/isp/service-plans/service-plan-pop.util.ts`
- `modulos/atualizacao-planos-por-pop.md`

**Modificados:**
- `apps/backend/scripts/migrations/lib/create-schema.js`
- `apps/backend/src/isp/service-plans/service-plans.service.ts`
- `apps/backend/src/isp/service-plans/service-plans.controller.ts`
- `apps/backend/src/isp/service-plans/dto/create-service-plan.dto.ts`
- `apps/backend/src/isp/service-plans/dto/update-service-plan.dto.ts`
- `apps/backend/src/isp/nas/nas.service.ts`
- `apps/frontend/src/lib/isp-api.ts`
- `apps/frontend/src/components/service-plans/ServicePlanForm.tsx`
- `apps/frontend/src/app/(admin)/contratos/novo/page.tsx`
- `apps/frontend/src/app/(admin)/clientes/novo/page.tsx`
- `apps/frontend/src/components/contracts/ChangePlanModal.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`
- `apps/frontend/src/components/layout/ChangelogModal.tsx`
- `apps/frontend/src/data/operation-manual.ts`

## Endpoints

| Metodo | Rota | Notas |
|--------|------|--------|
| GET | `/isp/service-plans/by-pop/:popId` | JWT + `@ProviderSlug()` |
| POST | `/isp/service-plans` | body opcional `popIds: number[]` |
| PATCH | `/isp/service-plans/:id` | `popIds` ausente = nao altera vinculos; `[]` = limpa (volta a todos os POPs) |

## Observacoes

- Contratos ja existentes nao sao alterados (sem backfill, sem validacao retroativa).
- POP no plano continua opcional.
- Contratos `radius_nas` nao mudam de comportamento (so o sync de perfil PPP do Mikrotik API e filtrado).
- Testar: cadastrar plano vinculado a um POP e confirmar que **nao** aparece no select de outro POP.
