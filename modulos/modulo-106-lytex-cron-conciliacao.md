# Modulo 106 — Cron de conciliacao Lytex

**Nome:** Fallback periodico quando o webhook nao confirma o pagamento
**Data:** 30/08/2026
**Status:** codigo no srv-dev, commit isolado; sem deploy em producao nesta tarefa
**Relacionado:** `modulos/modulo-105-lytex-webhook-parser.md`

---

## Contexto

O parser de webhook (f302c62) so da baixa depois de `GET /v2/invoices/:id` autenticado. Se a Lytex nao reenviar o webhook (rede, timeout, etc.), a fatura fica pendente ate alguem notar. Este cron fecha essa pendencia da lista de seguranca da Parte 4.

## O que foi implementado

- Extracao de `LytexService.confirmAndSettleInvoice` — a mesma conferencia autenticada + baixa + activity log + reativacao via ModuleRef, usada pelo webhook e pelo cron. `processWebhook` permanece com o mesmo comportamento (modulo-105).
- `LytexReconciliationService` com `@Cron('*/15 * * * *')` (mesmo estilo do scheduler PPPoE de 5 min; 15 min e o intervalo desta tarefa).
- Por provedor `active`/`trial` **com conta Lytex ativa** (`gateway_configs.gateway='lytex' AND active=1 AND deleted_at IS NULL`):
  - faturas `gateway='lytex' AND status IN ('pending','overdue') AND gateway_charge_id` preenchido
  - limite de 100 por provedor por execucao
  - try/catch por fatura
  - resumo: verificadas / baixadas / erros
- Consulta autenticada usa `payment_account_id` da fatura (`resolveConfigForConsult`), inclusive conta inativa na leitura.

Fatura ainda nao paga na API: log informativo, **sem** baixa (nao e SUSPEITO — e o caso normal do cron). Falha de GET ou valor divergente: erro, sem baixa, a fatura entra de novo na proxima execucao.

## Arquivos modificados

- `apps/backend/src/isp/gateways/lytex/lytex.service.ts` (extracao `confirmAndSettleInvoice`)
- `apps/backend/src/isp/scheduler/scheduler.module.ts` (registra o job; importa `GatewaysModule`)

## Arquivos criados

- `apps/backend/src/isp/scheduler/lytex-reconciliation.service.ts`
- `modulos/modulo-106-lytex-cron-conciliacao.md`

## Endpoints

Nenhum. Job interno. `runReconciliation('manual')` existe para teste/diagnostico.

## Pendencias

1. Chamado suporte Lytex (`suporte@lytex.com.br`) sobre `signature` — ainda aberto (modulo-105).
2. **Deploy em producao** deste cron: so apos confirmacao explicita de Luiz. Sem `./deploy.sh` nesta tarefa.

## Observacoes

- carlos-net (Lytex ativa/default) sera coberto assim que o deploy subir.
- bflink com conta Lytex inativa **nao** entra no escopo do cron (exige `active=1`); o webhook continua cobrindo faturas dessa conta via `resolveConfigForConsult`.
- Commit isolado: nao inclui carne/PDF/Efi/Sicoob.
