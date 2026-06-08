# Correcao: erro ao gerar PIX (invoiceId.replace is not a function)

## Problema

Ao gerar PIX na pagina do cliente (`/clientes/:id`), o backend retornava **Internal Server Error**.

Log de producao:
```
TypeError: invoiceId.replace is not a function
    at buildInvoiceTxId (pix-emv.util.ts:65)
    at InternalBillingService.generatePix (internal-billing.service.ts:96)
```

## Causa

O frontend envia `invoice_id` como **numero** (`target.id` da fatura). O NestJS repassa o valor sem converter para string. A funcao `buildInvoiceTxId` chamava `.replace()` diretamente no valor.

## Correcao

1. **`pix-emv.util.ts`** — `buildInvoiceTxId` aceita `string | number` e usa `String(invoiceId)` antes de processar.
2. **`client-billing.controller.ts`** — endpoint `POST .../billing/pix` normaliza `invoice_id` com `String(invoiceId)` antes de delegar ao service.

## Arquivos modificados

- `apps/backend/src/isp/gateways/internal/pix-emv.util.ts`
- `apps/backend/src/isp/clients/client-billing.controller.ts`

## Correcao adicional (frontend)

Erro no console apos gerar PIX:
```
TypeError: D.id.slice is not a function
```

A API retorna `id` numerico; o modal chamava `.slice()` direto. Corrigido com helper `shortId()` e abertura automatica do modal apos gerar PIX.

## Arquivos modificados (frontend)

- `apps/frontend/src/components/clients/ClientBillingTab.tsx`
