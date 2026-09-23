# Correcao — Vencimento e ordem dos boletos em todo o sistema

data=2026-09-22
escopo=todos os provedores e clientes
ambiente=app-k3s

---

## O que vale para todo o sistema

1. Data civil (vencimento, nascimento, inicio de contrato) nao recua 1 dia no fuso do Brasil.
2. Listas de boletos/faturas do cliente ficam em ordem crescente (2026 → 2027).

## Onde

- Ficha do cliente (Financeiro, dados, contrato)
- Central do assinante (portal)
- Financeiro / faturamento / relatorios
- Geracao de boleto Efí, Asaas, Lytex e Sicoob (`toDateOnlyString`)

## Arquivos principais

- `apps/frontend/src/lib/format-date.ts`
- `apps/frontend/src/lib/portal-utils.ts`
- `apps/frontend/src/lib/company-finance-utils.ts`
- `apps/frontend/src/components/clients/ClientBillingTab.tsx`
- `apps/backend/src/isp/clients/client-billing.service.ts`
- `apps/backend/src/isp/invoices/invoices.service.ts`
- `apps/backend/src/isp/financial/financial.service.ts`
- `apps/backend/src/portal/portal.service.ts`
- `apps/backend/src/isp/gateways/{asaas,lytex,sicoob}.service.ts`

## Deploy

imagens=`provix-frontend:date-order-system` e `provix-backend:date-order-system`
namespace=provix-test
deploy_aplicacao=sim
