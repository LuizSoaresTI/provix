# Correcao — Imprimir Carne sem gerar faturas de novo

## Problema
O botao "Imprimir Carne (com capa)" na aba Financeiro abria o mesmo fluxo de geracao (`CarneModal`), criando novas faturas e PIX ao confirmar.

## Solucao
Dois fluxos separados:

1. **Gerar Carne** — abre modal, preview e `POST /carne/generate` (cria faturas)
2. **Imprimir Carne (com capa)** — busca faturas existentes e imprime direto (sem INSERT)

## Backend
- `CarneService.getCarnePrintData()` — busca faturas `pending`/`overdue` com PIX do contrato, monta capa e parcelas
- `GET /api/isp/contracts/:contractId/carne/print`

## Frontend
- `getCarnePrintData()` em `api.ts`
- `handlePrintCarne()` em `ClientBillingTab.tsx` chama endpoint e `printCarneCompleto()`
- Botoes separados: "Gerar Carne" e "Imprimir Carne (com capa)"

## Arquivos modificados
- `apps/backend/src/isp/financial/carne.service.ts`
- `apps/backend/src/isp/contracts/contracts.controller.ts`
- `apps/frontend/src/lib/api.ts`
- `apps/frontend/src/components/clients/ClientBillingTab.tsx`
