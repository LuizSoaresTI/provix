# Módulo 4 — Financeiro + Refatoração Visual

**Status:** ✅ Concluído  
**Data de execução:** 01/06/2026

---

## O que foi implementado

### Backend — Financeiro do provedor
- `InvoicesModule` — CRUD completo de faturas no schema do provedor
- Geração individual de fatura a partir de contrato ativo
- Geração em lote — todos os contratos ativos de uma vez
- Cálculo automático de multa (2%) e juros diário (0,033%) baseado em isp_settings
- Baixa manual de pagamento com forma de pagamento
- Cancelamento de fatura (não permite cancelar fatura paga)
- Atualização automática de faturas vencidas (pending → overdue)
- Estatísticas financeiras do mês corrente

### Backend — Faturamento SaaS (Super Admin)
- `SaasInvoicesModule` — faturamento SaaS dos provedores
- Entity `SaasInvoice` mapeando tabela `saas_invoices` do provix_core
- Geração, pagamento e cancelamento de faturas SaaS
- Estatísticas do mês

### Novos endpoints — provedor
- GET /api/isp/invoices
- GET /api/isp/invoices/stats
- GET /api/isp/invoices/:id
- POST /api/isp/invoices/generate
- POST /api/isp/invoices/generate-batch
- PATCH /api/isp/invoices/:id/pay
- PATCH /api/isp/invoices/:id/cancel
- PATCH /api/isp/invoices/update-overdue

### Novos endpoints — super admin
- GET /api/saas/invoices
- GET /api/saas/invoices/stats
- GET /api/saas/invoices/:id
- POST /api/saas/invoices/generate
- PATCH /api/saas/invoices/:id/pay
- PATCH /api/saas/invoices/:id/cancel

### Frontend — Financeiro do provedor
- /financeiro — dashboard financeiro + listagem de faturas com filtros
- /financeiro/gerar — geração individual e em lote (tabs)
- /financeiro/:id — detalhes com ações por status (pagar, cancelar)

### Frontend — Faturamento SaaS (Super Admin)
- /faturamento — listagem de faturas SaaS + cards de stats
- /faturamento/gerar — gerar fatura para provedor (valor auto do plano)
- /faturamento/:id — detalhes com pagamento e cancelamento

### Refatoração Visual
- Sidebar: fundo preto #0a0a0a (light) / #111111 (dark), hover laranja #F97316, ativo vermelho #DC2626
- TopBar: toggle dark/light, avatar com iniciais, botão sair
- Login: layout duas colunas no desktop, decoração sutil no lado esquerdo
- ThemeProvider: defaultTheme dark, sem herdar do sistema
- Componentes reutilizáveis: `StatusBadge`, `MetricCard`
- Dashboards atualizados com MetricCard e StatusBadge
- Tailwind config atualizado com cores da sidebar e primary

---

## Observações

- Multa e juros calculados com base nos isp_settings do provedor
- Sem integração bancária — pagamentos regi