# Modulo 40 — Webhook roteamento por conta (accountId na URL)

## Descricao

Adiciona segmento opcional `accountId` nas URLs de webhook para identificar a **conta portadora especifica** que recebeu a notificacao, sem quebrar as URLs legadas (sem `accountId`) ja cadastradas nos paineis Efi/Asaas/Sicoob.

## Trava do modulo 39 — PERMANECE ATIVA

A funcao `assertSingleActiveAccountOrThrow` **nao foi removida nem alterada** nesta tarefa. A geracao de cobranca continua bloqueada quando existem 2+ contas ativas do mesmo tipo (exceto `internal`).

Esta tarefa apenas **habilita receber** webhooks no formato novo. A trava so deve ser revisada apos Luiz validar o roteamento end-to-end com sandbox real (prompt D).

## O que foi implementado

### Rotas novas (mantendo legadas intactas)

| Gateway | Legada (inalterada) | Nova (com accountId) |
|---------|---------------------|----------------------|
| Efi PIX | GET/POST `/webhooks/efi/pix/:slug` | GET/POST `/webhooks/efi/pix/:slug/:accountId` |
| Efi Boleto | POST `/webhooks/efi/boleto/:slug` | GET/POST `/webhooks/efi/boleto/:slug/:accountId` |
| Asaas | GET/POST `/webhooks/asaas/:slug` | GET/POST `/webhooks/asaas/:slug/:accountId` |
| Sicoob PIX | GET/POST `/webhooks/sicoob/pix/:slug` | GET/POST `/webhooks/sicoob/pix/:slug/:accountId` |
| Sicoob Boleto | GET/POST `/webhooks/sicoob/boleto/:slug` | GET/POST `/webhooks/sicoob/boleto/:slug/:accountId` |

### Processamento com `accountId` opcional

Quando `accountId` informado:

- Valida que a conta existe no schema do slug e pertence ao tipo da rota
- Reconciliacao inclui `AND payment_account_id = ?` na query de faturas
- Efi boleto usa `getConfigById(accountId)` para consultar notificacao

Quando `accountId` **nao** informado (rota legada): comportamento identico ao anterior.

### URLs por conta (modulo 38)

`GET /isp/gateways/accounts/:id` passa a incluir `webhook_urls`:

```json
{
  "pix": "https://app.provixisp.com.br/api/webhooks/efi/pix/bflink/1",
  "boleto": "https://app.provixisp.com.br/api/webhooks/efi/boleto/bflink/1"
}
```

Telas de configuracao unica (`save*Config`) continuam exibindo URL legada (sem accountId).

### Utilitario `gateway-webhook.util.ts`

- `validateWebhookAccount()`
- `buildAccountWebhookUrls()` / `buildLegacyWebhookUrls()`
- `getApiBaseUrl()`

### Correcao colateral (Efi)

`logGatewayPayment` usava `invoiceId.slice()` com ID numerico do MariaDB, causando HTTP 500 apos reconciliacao bem-sucedida. Corrigido para `String(invoiceId).slice()`.

## Nao alterado

- `assertSingleActiveAccountOrThrow` (modulo 39)
- Endpoints `save*Config` e telas legadas
- Webhooks ja cadastrados externamente (recadastro manual futuro)
- Cache OAuth Sicoob (modulo 39)

## Arquivos

| Acao | Arquivo |
|------|---------|
| Criado | `apps/backend/src/isp/gateways/gateway-webhook.util.ts` |
| Modificado | `apps/backend/src/isp/gateways/efi/efi-webhook.controller.ts` |
| Modificado | `apps/backend/src/isp/gateways/efi/efi.service.ts` |
| Modificado | `apps/backend/src/isp/gateways/asaas/asaas-webhook.controller.ts` |
| Modificado | `apps/backend/src/isp/gateways/asaas/asaas.service.ts` |
| Modificado | `apps/backend/src/isp/gateways/sicoob/sicoob-webhook.controller.ts` |
| Modificado | `apps/backend/src/isp/gateways/sicoob/sicoob.service.ts` |
| Modificado | `apps/backend/src/isp/gateways/gateway-accounts.service.ts` |
| Criado | `modulos/modulo-40-webhook-roteamento-por-conta.md` |

## Testes Passo 4 — bflink (Efi PIX)

Faturas sinteticas:

| id | payment_account_id | gateway_charge_id | status inicial |
|----|-------------------|-------------------|----------------|
| 4 | 1 | TX-WH-ACC1 | pending |
| 5 | 2 | TX-WH-ACC2 | pending |

### Teste 3 — rota legada

`POST /api/webhooks/efi/pix/bflink` body `{"pix":[{"txid":"TX-WH-ACC1"}]}`

Resposta: `{"ok":true}`

Resultado: fatura TX-WH-ACC1 **paid**, TX-WH-ACC2 **pending**

### Teste 4a — rota nova accountId=1

`POST /api/webhooks/efi/pix/bflink/1` body `{"pix":[{"txid":"TX-WH-ACC1"}]}` (apos reset ACC1)

Resposta: `{"ok":true}` — ACC1 paid, ACC2 pending

### Teste 4b — rota nova accountId=1 com txid da conta 2

`POST /api/webhooks/efi/pix/bflink/1` body `{"pix":[{"txid":"TX-WH-ACC2"}]}`

Resposta: `{"ok":true}` — ACC2 permanece **pending** (filtro por payment_account_id funcionou)

### Teste 5 — rota nova accountId=2

`POST /api/webhooks/efi/pix/bflink/2` body `{"pix":[{"txid":"TX-WH-ACC2"}]}`

Resposta: `{"ok":true}` — ACC2 **paid**, ACC1 permanece paid

Cleanup: faturas sinteticas removidas; conta id=1 desativada novamente.
