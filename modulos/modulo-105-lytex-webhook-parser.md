# Modulo 105 — Parser de webhook Lytex com verificacao autenticada obrigatoria

**Nome:** Baixa automatica Lytex sem validacao de assinatura (doc oficial incompleta)
**Data:** 30/08/2026
**Status:** codigo commitado no srv-dev; sem deploy em producao nesta tarefa (aguarda confirmacao de Luiz)
**Relacionado:** `modulos/modulo-101-lytex-gateway.md`

---

## Contexto

O parser de webhook Lytex (`processWebhook` + `markInvoicePaidFromGateway`) existia so no working tree — nunca tinha sido commitado nem revisado. O provedor **carlos-net** (producao real) usa Lytex como gateway padrao.

A documentacao oficial da Lytex (OpenAPI `Lytex Pagamentos API` 2.0.0, SPA docs-pay.lytex.com.br) **nao especifica** como validar o campo `signature` do payload. O campo aparece nos webhooks reais (base64 ~44 chars) mas o spec nao cita HMAC, chave nem o que e assinado.

Decisao: **nao chutar algoritmo de HMAC**. Mitigacao adotada neste modulo.

## Mitigacao — GET autenticado obrigatorio antes da baixa

Antes de marcar qualquer fatura como paga a partir de um webhook:

1. Localizar a fatura Provix (`gateway_charge_id` = `data.invoiceId`, fallback `referenceId` `provix-{slug}-{id}`).
2. Chamar `consultarFatura(slug, invoiceId, accountId?)` — `GET /v2/invoices/:id` autenticado com `client_id`/`client_secret` da conta portadora.
3. So baixar se a API confirmar:
   - status pago (`paid` / `liquidated` / `payed`)
   - valor compativel com `invoices.total` (centavos OpenAPI ou reais)
4. Falha de rede/timeout/HTTP de erro: **nao** marca como paga; log de erro; `processWebhook` retorna `false` (log cru permanece `processed=0` para o cron de conciliacao futuro).
5. Consulta OK mas status nao pago, ou valor diverge: log **SUSPEITO** (slug, invoiceId, divergencia); **nao** marca como paga.
6. Fatura local ja `paid`: apos consulta confirmando pago, retorna sucesso **idempotente** (nao rebaixa, nao duplica activity log).
7. Endpoint continua respondendo **200** mesmo se o processamento falhar (exigencia da doc Lytex). Controller com try/catch.

A conta portadora pode estar **inativa** na leitura (`resolveConfigForConsult`): faturas emitidas antes da desativacao (ex: bflink id=2) ainda precisam ser confirmadas na API. Emissao (`resolveConfig`) continua exigindo conta ativa.

Nao ha validacao de `signature` / HMAC nesta etapa.

## O que foi implementado / commitado

- Parser de webhook (`processWebhook`, `findInvoiceForWebhook`, `markInvoicePaidFromGateway`).
- Reativacao best-effort via `ModuleRef` + `ContractsService.reactivateIfNoOverdueDebt`.
- Activity log de baixa automatica.
- `consultarFatura` obrigatorio antes da baixa, com conferencia de status e valor.

## Arquivos modificados

- `apps/backend/src/isp/gateways/lytex/lytex.service.ts`
- `apps/backend/src/isp/gateways/lytex/lytex-webhook.controller.ts`

## Arquivos criados

- `modulos/modulo-105-lytex-webhook-parser.md`

## Endpoints

Nenhum endpoint novo. `POST /api/webhooks/lytex/:slug` passa a processar o payload (antes so gravava cru).

## Pendencias

1. **Chamado suporte Lytex** (`suporte@lytex.com.br`): pedir especificacao oficial do algoritmo de `signature` (HMAC, chave, canonicalizacao). Quando houver resposta, adicionar essa camada **extra** (nao substitui a consulta autenticada).
2. **Cron de conciliacao:** implementado no modulo-106 (`LytexReconciliationService`, a cada 15 min). Webhooks com consulta autenticada falha (`processed=0`) passam a ser cobertos por esse fallback apos o deploy.
3. **Deploy em producao** do parser (f302c62): feito em 30/08/2026. O cron do modulo-106 ainda aguarda deploy separado.

## Observacoes

- carlos-net: Lytex default ativa em producao.
- bflink: conta Lytex id=2 inativa (teste de 28/08); faturas 39/40 pagas R$ 5,00 com webhooks reais ids 3–8.
- Commit isolado: nao inclui carne/PDF/Efi/Sicoob (WIP separado no working tree).
