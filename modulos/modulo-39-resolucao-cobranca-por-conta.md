# Modulo 39 — Resolucao de cobranca por conta (payment_account_id)

## Descricao

A geracao de cobranca (PIX, boleto, carne, auto-boleto) passa a resolver a **conta portadora especifica** via `payment_account_id`, com fallback para a conta `is_default` do tipo quando o contrato ainda nao tem ID preenchido.

Inclui **trava de ambiguidade**: se existirem **2+ contas ativas** do mesmo tipo (`efi`, `asaas`, `sicoob`) no provider, a geracao e **bloqueada** com erro claro. **Nao se aplica a `internal`** (confirmacao manual, sem webhook).

> **Importante:** Esta trava deve ser **revisada/removida** quando o prompt D (webhook roteado por `accountId` na URL) for implementado.

## O que foi implementado

### Utilitario compartilhado `gateway-billing.util.ts`

| Funcao | Uso |
|--------|-----|
| `assertSingleActiveAccountOrThrow(slug, gatewayType)` | Bloqueia geracao se COUNT(active) > 1 (exceto internal) |
| `resolvePaymentAccount(slug, paymentAccountId, gatewayType)` | `payment_account_id` primeiro; fallback `gateway` -> `is_default=1` |
| `assertPaymentAccountActive(slug, accountId)` | Erro se conta inativa |

Mensagem de bloqueio (literal):

```
Existem multiplas contas ativas do tipo {tipo} para este provedor. A geracao de cobranca fica bloqueada nesse cenario ate o roteamento de webhook por conta estar disponivel. Desative uma das contas em Portadores antes de continuar.
```

### Servicos de gateway

- `getConfigById(slug, accountId)` adicionado em **Efi**, **Asaas**, **Sicoob**, **Internal**
- `getConfig(slug)` **mantido intacto** (webhooks e telas legadas)
- `generatePix` / `generateBoleto` aceitam `accountId?` opcional
- UPDATE em `invoices` preenche **`payment_account_id`** junto com `gateway`
- **Sicoob:** cache OAuth chaveado por `account:{id}`; fallback `${slug}:sicoob`
- **Efi:** sem cache OAuth (SDK instanciado por chamada); nenhuma alteracao de cache necessaria

### client-billing.service.ts

- `resolveAccountForInvoice()` substitui resolucao so por tipo
- Checagens de ambiguidade e conta ativa antes de gerar
- Repasse de `accountId` para servicos especificos

### carne.service.ts

- Resolucao por conta do contrato na geracao (nao no preview)
- INSERT de faturas com `gateway` + `payment_account_id`
- `generateCarneCharge` usa `accountId`

### contracts.service.ts

- `generateAutoBoletoIfConfigured()` corrigido: usa conta do **proprio contrato** (`payment_account_id` + fallback), verifica `auto_boleto` **dessa conta**, aplica checagens de ambiguidade/active

## Nao alterado

- Controllers de **webhook**
- Endpoints CRUD de portadores (modulo 38)
- Colunas legadas `contracts.gateway` / `invoices.gateway` (continuam preenchidas)
- `./deploy.sh` nao executado nesta tarefa

## Arquivos

| Acao | Arquivo |
|------|---------|
| Criado | `apps/backend/src/isp/gateways/gateway-billing.util.ts` |
| Modificado | `apps/backend/src/isp/gateways/efi/efi.service.ts` |
| Modificado | `apps/backend/src/isp/gateways/asaas/asaas.service.ts` |
| Modificado | `apps/backend/src/isp/gateways/sicoob/sicoob.service.ts` |
| Modificado | `apps/backend/src/isp/gateways/internal/internal-billing.service.ts` |
| Modificado | `apps/backend/src/isp/clients/client-billing.service.ts` |
| Modificado | `apps/backend/src/isp/financial/carne.service.ts` |
| Modificado | `apps/backend/src/isp/contracts/contracts.service.ts` |
| Criado | `modulos/modulo-39-resolucao-cobranca-por-conta.md` |

## Testes Passo 3 — bflink

Estado inicial: conta id=1 (efi, inactive), id=2 (efi, active, is_default). Contrato/fatura apontando para conta 2.

### Teste 2 — 1 conta efi ativa

`POST /isp/clients/{clientId}/billing/pix` com `invoice_id=1`, `gateway=efi`:

```json
{
  "message": "SDK Efí não instalado. Execute: npm install sdk-typescript-apis-efi",
  "error": "Bad Request",
  "statusCode": 400
}
```

A trava de ambiguidade **nao** disparou (erro veio do SDK Efi apos passar resolucao/checagens). `assertSingleActiveAccountOrThrow` OK.

### Teste 3 — 2 contas efi ativas (toggle-active id=1)

```json
{
  "message": "Existem multiplas contas ativas do tipo efi para este provedor. A geracao de cobranca fica bloqueada nesse cenario ate o roteamento de webhook por conta estar disponivel. Desative uma das contas em Portadores antes de continuar.",
  "error": "Bad Request",
  "statusCode": 400
}
```

### Teste 4 — conta id=1 desativada novamente

Mesmo erro do SDK Efi (nao bloqueio de ambiguidade) — geracao volta a passar das checagens internas.

## Observacoes

- Ambiente srv-dev nao tem SDK Efi instalado; teste de preenchimento pos-geracao de `payment_account_id` na fatura depende de credenciais/SDK validos. A logica de UPDATE esta nos servicos Efi/Asaas/Sicoob/Internal.
- Auto-boleto silenciosamente ignora falhas de ambiguidade/conta (comportamento conservador, igual a skips anteriores).
