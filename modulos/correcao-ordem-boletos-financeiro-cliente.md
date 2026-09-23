# Correcao — Ordem crescente dos boletos na ficha financeira

data=2026-09-22
provedor=superget
cliente=PAOLA NOBRE DE SOUSA (id 348)
contrato=349
vencimento=dia 5
cadastro=2026-09-22
ambiente=app-k3s

---

## Relato

Na aba Financeiro os boletos apareciam de 2027 para 2026. O usuario pediu ordem crescente (2026 → 2027).

## Diagnostico

Titulos no banco ja estavam corretos e em sequencia (2026-10-05 a 2027-09-05). A consulta da ficha listava `ORDER BY due_date DESC`.

## Alteracao

- Backend: `ORDER BY i.due_date ASC, i.id ASC` em `client-billing.service.ts` `findAll`
- Frontend: mesma ordem na aba Financeiro (`ClientBillingTab.tsx`)

## Arquivos

- `apps/backend/src/isp/clients/client-billing.service.ts`
- `apps/frontend/src/components/clients/ClientBillingTab.tsx`

## Deploy

imagens=`provix-frontend:boleto-order-asc` e `provix-backend:boleto-order-asc`
namespace=provix-test
deploy_aplicacao=sim
