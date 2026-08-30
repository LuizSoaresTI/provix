# Cobrança unificada entre contratos

Nome: Cobrança unificada (estilo SGP)
Data: 29/08/2026

## Descricao

Um cliente pode ter varios pontos de internet (cada um um contrato: PPPoE, plano, POP). A unificacao e so da cobranca: os pontos extras nao geram boleto proprio; o valor entra na fatura do contrato principal.

Nao substitui `skip_auto_billing` (nao cobra e nao suspende). Na unificacao o valor e cobrado e, em atraso, todos os PPPoE do grupo sao suspensos; na baixa, todos sao liberados.

## Regras

- Nao unifica sozinho. Caixinha **Unificar cobranca** na aba Contratos do cliente. Marcada, aparece um select multiplo para escolher os contratos.
- O principal e sempre o mais antigo do grupo (`created_at` mais cedo, depois menor `id`). O principal nunca aponta para outro.
- Filhos gravam `contracts.unified_billing_parent_id` apontando para o principal.
- Fatura/carne sai no principal: vencimento, portador e forma de cobranca dele; valor = soma dos planos do grupo.
- Texto do boleto: `Cobranca Unificada, ID 54 150 MEGA + ID 55 200 MEGA`.
- Endereco no boleto: cadastro do cliente (`clients.address_*`), nao o endereco de instalacao do ponto.
- Atraso da fatura unica bloqueia todos os PPPoE do grupo. Pagamento/baixa libera todos.

## Atualizacao 30/08/2026 — suspensao em cascata sempre automatica

Antes, `suspendContract` so chamava `suspendUnifiedPeers` quando o chamador passava `{ cascadeUnified: true }`. O scheduler e o rebloqueio de promessa passavam a flag; o PATCH interno (`updateStatus`) e a API publica (`POST /v1/contracts/:id/suspend`) nao passavam. Suspender o principal pelo painel deixava os irmaos ativos na rede, contradizendo a UI.

A cascata de **suspensao** agora e automatica dentro de `suspendContract`: qualquer porta de entrada que suspenda um contrato de um grupo com 2+ membros suspende os peers ativos. A flag `cascadeUnified` nos chamadores antigos e ignorada (mantida na assinatura so por compatibilidade).

Protecao contra loop: `suspendUnifiedPeers` chama `suspendContract` nos peers com `{ skipUnifiedCascade: true }`, alem de pular o proprio id e membros que ja nao estao `active`.

**Assimetria intencional (nao alterada neste passo):** a reativacao em cascata continua **somente** no fluxo de pagamento/baixa (`reactivateIfNoOverdueDebt`). PATCH `status=active` e `POST /v1/contracts/:id/reactivate` reativam so o contrato clicado. Suspender e o lado critico (cliente nao pode ficar navegando num ponto irmao); ficar suspenso a mais um pouco no irmao, ate a baixa ou um reativar manual, e aceitavel.

## Arquivos

Criados:
- `apps/backend/scripts/migrations/v068_cobranca_unificada.js`
- `apps/backend/src/isp/contracts/unified-billing.util.ts`
- `apps/backend/src/isp/contracts/dto/set-unified-billing.dto.ts`
- `modulos/modulo-cobranca-unificada.md`

Modificados:
- `apps/backend/src/isp/contracts/contract.entity.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/backend/src/isp/contracts/contracts.controller.ts`
- `apps/backend/src/isp/invoices/invoices.service.ts`
- `apps/backend/src/isp/financial/carne.service.ts`
- `apps/backend/src/isp/scheduler/billing-scheduler.service.ts`
- `apps/backend/src/isp/payment-promises/payment-promises.service.ts`
- `apps/backend/src/isp/reports/reports.service.ts`
- `apps/backend/src/isp/gateways/efi/efi.service.ts`
- `apps/backend/src/isp/gateways/asaas/asaas.service.ts`
- `apps/backend/src/isp/gateways/sicoob/sicoob.service.ts`
- `apps/backend/src/isp/gateways/lytex/lytex.service.ts`
- `apps/backend/src/isp/gateways/internal/hybrid-boleto.service.ts`
- `apps/backend/scripts/migrations/lib/create-schema.js`
- `apps/frontend/src/app/(admin)/clientes/[id]/page.tsx` — checkbox, select, coluna Data de Cadastro, badges
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`

## Endpoints

- `PUT /isp/contracts/client/:clientId/cobranca-unificada`
  - Body: `{ "enabled": true, "contract_ids": [54, 55] }`
  - `enabled: false` limpa a unificacao do cliente

## Atualizacao 30/08/2026 — formalizacao git (controller, DTO, faturamento, frontend)

A cascata de suspensao (`unified-billing.util.ts` + `suspendContract`/`suspendUnifiedPeers`) e a migration v068 ja estavam no git (`ed232c1` e `d130571`). Esta etapa commitou o restante da feature que ainda estava so como WIP (srv-dev = VPS-APP, md5 identicos):

- `apps/backend/src/isp/contracts/contracts.controller.ts` — `PUT /isp/contracts/client/:clientId/cobranca-unificada`
- `apps/backend/src/isp/contracts/contract.entity.ts` — coluna TypeORM `unified_billing_parent_id`
- `apps/backend/src/isp/contracts/dto/set-unified-billing.dto.ts`
- `apps/backend/scripts/migrations/lib/create-schema.js` — coluna + indice em schema novo
- `apps/backend/src/isp/invoices/invoices.service.ts` — filho nao gera fatura; pai soma o grupo; lote ignora filhos
- `apps/backend/src/isp/scheduler/billing-scheduler.service.ts` — `{ cascadeUnified: true }` (redundante pos-ed232c1, inofensivo)
- `apps/backend/src/isp/payment-promises/payment-promises.service.ts` — idem
- `apps/frontend/src/app/(admin)/clientes/[id]/page.tsx` — Unificar cobranca
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx` — badge Unificado no #N
- `apps/frontend/src/app/(admin)/configuracoes/cobranca/page.tsx` — redirect legado para portadores

Ainda **nao** entram neste commit (WIP misturado com Lytex/outros): `carne.service.ts`, `reports.service.ts`, e os gateways (`efi`, `asaas`, `sicoob`, `lytex`, `hybrid-boleto`) que aplicam `applyUnifiedPlanName` no texto do boleto. Ficam para tarefa futura, sem `git add` conjunto.

## Observacoes

- Tabela de contratos na ficha ganhou a coluna **Data de Cadastro** (`created_at`) para identificar o mais antigo.
- Relatorio "Clientes sem fatura" ignora filhos unificados (a cobranca fica no principal) — hunk ainda so no working tree de `reports.service.ts`.
- Exemplo SuperGet: Valeria (cliente 52) — contrato 54 principal (R$ 60) + 55 (R$ 70) = fatura unica R$ 130 no 54.
