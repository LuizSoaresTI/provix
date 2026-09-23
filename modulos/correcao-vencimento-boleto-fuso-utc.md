# Correcao — Vencimento do boleto aparente dia 4 (fuso UTC)

data=2026-09-22
provedor=superget
cliente=GENIVAL PINTO DA SILVA (id 169)
contrato=172
vencimento_contrato=dia 5
ambiente=app-k3s (https://app.provixisp.com.br)
autorizado_por=Luiz (relato nesta conversa)

---

## Relato

O boleto do cliente aparecia com vencimento no dia 4, mas o contrato e dia 5.

## Diagnostico

| Fonte | Vencimento |
|-------|------------|
| Contrato `due_day` (banco-1 e VPS-BANCO) | 5 |
| Faturas pending `#2556`–`#2567` (`due_date`) | dia 5 (2026-10-05 … 2027-09-05) |
| Boleto Efí charge `1060979873` (carne 1/12) | **05/10/2026** |

O boleto real na Efí esta correto. O Provix mostrava dia 4 na aba Financeiro e nos modais de boleto.

**Causa:** `new Date('2026-10-05')` e `2026-10-05T00:00:00.000Z` sao meia-noite UTC. No fuso `America/Sao_Paulo` isso vira 04/10 21:00. A coluna MySQL e `DATE` (data civil), nao instante UTC.

## O que foi alterado

### Frontend
- Novo `apps/frontend/src/lib/format-date.ts` (`formatDateBr`) — usa YYYY-MM-DD civil; so aplica relogio local em datetime com hora
- Aba financeiro do cliente, modal de boleto, recibo, promessa, listagem `/financeiro`

### Backend
- `DATE_FORMAT(due_date, '%Y-%m-%d')` nas consultas da ficha financeira
- `formatDueDate` do carne Efí passa a usar `toDateOnlyString` (nao recua 1 dia se o driver devolver Date em UTC)

## Arquivos

- criado: `apps/frontend/src/lib/format-date.ts`
- modificado: `ClientBillingTab.tsx`, `BoletoPdfModal.tsx`, `HybridBoletoModal.tsx`, `InvoiceReceiptModal.tsx`, `PaymentPromiseModal.tsx`, `PaymentPromiseBadge.tsx`
- modificado: `apps/frontend/src/app/(admin)/financeiro/page.tsx`, `financeiro/[id]/page.tsx`
- modificado: `apps/backend/src/isp/clients/client-billing.service.ts`
- modificado: `apps/backend/src/isp/financial/financial.service.ts`
- modificado: `apps/backend/src/isp/financial/carne.service.ts`

## Observacoes

- Nao reemitir o carne deste cliente: a Efí ja esta no dia 5
- Hard refresh (Ctrl+Shift+R) apos o deploy do frontend
- Outras telas com `new Date(due_date).toLocaleDateString` ainda podem recuar 1 dia (faturamento SaaS, datas de contrato)

## Deploy app-k3s

- imagens: `provix-frontend:due-date-fix` e `provix-backend:due-date-fix`
- namespace `provix-test` — rollout ok
- API_URL do frontend mantida: `https://app.provixisp.com.br/api`

segredo_impresso=nao
tipo_correcao=exibicao + serializacao de DATE
deploy_aplicacao=sim (frontend + backend no app-k3s)
