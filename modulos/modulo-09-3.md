# Modulo 9.3 — Scheduler de Bloqueio + Gestao de Cobrancas

**Status:** Concluido  
**Atualizado em:** 04/06/2026

---

## O que foi implementado

### 1. Scheduler de bloqueio automatico

- Cron diario as **09h** (`BillingSchedulerService`)
- Para cada provedor ativo/trial:
  - Le `block_days_after_due` de `gateway_configs`
  - Busca contratos **ativos** com fatura pendente/vencida alem da tolerancia
  - Marca faturas como `overdue`
  - Suspende contrato via `ContractsService.suspendContract` (Mikrotik profile `suspenso`)
  - Registra em `activity_logs` como **Sistema**

### 2. Geracao automatica de boleto/carne

- Campos em `gateway_configs`: `auto_boleto`, `auto_boleto_months` (6 ou 12), `block_days_after_due`
- Ao ativar contrato (`inactive` -> `active` em `updateStatus`):
  - Se gateway ativo com `auto_boleto = 1`
  - E usuario for `admin` ou `financial` (quando informado)
  - Cria N faturas mensais e gera boleto no Efi ou Asaas

### 3. Gestao de cobrancas no cliente

- Endpoints em `/api/isp/clients/:clientId/billing`
- Aba **Financeiro** no cadastro do cliente com tabela, filtros e modais PIX/Boleto/Baixa

---

## Banco de dados

### Migration `migrate-module-9-3.js`

Colunas em `gateway_configs` (todos os schemas ISP):

| Coluna | Tipo | Default |
|--------|------|---------|
| `auto_boleto` | TINYINT(1) | 0 |
| `auto_boleto_months` | TINYINT UNSIGNED | 6 |
| `block_days_after_due` | TINYINT UNSIGNED | 1 |

```bash
cd apps/backend
node scripts/migrate-module-9-3.js
```

---

## Backend — arquivos

### Criados

| Arquivo |
|---------|
| `apps/backend/scripts/migrate-module-9-3.js` |
| `apps/backend/src/isp/scheduler/billing-scheduler.service.ts` |
| `apps/backend/src/isp/scheduler/scheduler.module.ts` |
| `apps/backend/src/isp/clients/client-billing.service.ts` |
| `apps/backend/src/isp/clients/client-billing.controller.ts` |
| `apps/backend/src/isp/gateways/dto/gateway-billing-options.dto.ts` |

### Modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/package.json` | `@nestjs/schedule` |
| `apps/backend/src/app.module.ts` | `ScheduleModule.forRoot()`, `SchedulerModule` |
| `apps/backend/src/isp/contracts/contracts.service.ts` | `generateAutoBoletoIfConfigured` |
| `apps/backend/src/isp/contracts/contracts.module.ts` | import `GatewaysModule` |
| `apps/backend/src/isp/gateways/gateways.service.ts` | campos de cobranca no save/get |
| `apps/backend/src/isp/gateways/dto/save-efi-config.dto.ts` | estende billing options |
| `apps/backend/src/isp/gateways/dto/save-asaas-config.dto.ts` | estende billing options |
| `apps/backend/src/isp/clients/clients.module.ts` | billing controller/service |
| `apps/backend/src/isp/gateways/gateways.module.ts` | `forwardRef` circular |

---

## Endpoints

| Metodo | Rota | Permissao |
|--------|------|-----------|
| GET | `/api/isp/clients/:clientId/billing` | autenticado |
| POST | `/api/isp/clients/:clientId/billing/pix` | autenticado |
| POST | `/api/isp/clients/:clientId/billing/boleto` | admin, financial |
| PATCH | `/api/isp/clients/:clientId/billing/:invoiceId/manual-pay` | admin, financial |
| PATCH | `/api/isp/clients/:clientId/billing/:invoiceId/update-due-date` | admin, financial |
| GET | `/api/isp/clients/:clientId/billing/:invoiceId/receipt` | autenticado |

---

## Frontend — arquivos

| Arquivo | Alteracao |
|---------|-----------|
| `apps/frontend/src/lib/api.ts` | funcoes de billing do cliente |
| `apps/frontend/src/components/clients/ClientBillingTab.tsx` | aba Financeiro completa |
| `apps/frontend/src/app/(admin)/clientes/[id]/page.tsx` | usa `ClientBillingTab` |
| `apps/frontend/src/components/gateways/GatewayConfigModal.tsx` | secao Cobrancas + bloqueio |

---

## Deploy

```bash
cd apps/backend
npm install @nestjs/schedule --legacy-peer-deps
node scripts/migrate-module-9-3.js

cd /var/www/provix
./deploy.sh all
```

### Validar scheduler

```bash
pm2 logs provix-backend --lines 30
# Apos as 09h ou reinicio: [BillingSchedulerService] Scheduler de bloqueio iniciado
```

---

## Atualizacao — Comprovante de Pagamento (04/06/2026)

### O que foi adicionado

- Campos `paid_by` e `paid_by_id` em `invoices` — registra quem fez a baixa manual
- Migration `migrate-invoice-paid-by.js`
- Endpoint `GET /api/isp/clients/:clientId/billing/:invoiceId/receipt` — dados do comprovante
- `InvoiceReceipt.ts` — gera HTML do comprovante e abre para impressao
- Badge "PIX pago" / "Boleto pago" apos baixa (verde); "PIX gerado" / "Boleto gerado" (azul)
- Botao "Ver Comprovante" substitui "Baixa Manual" apos pagamento
- Modal "Ver PIX" apos baixa exibe QR Code inativo + data e usuario da baixa
- Comprovante imprimivel com: dados do provedor, cliente, plano, valor, data, forma de pagamento, quem baixou e QR Code inativo
- Baixa manual registra entrada em `activity_logs`

### Arquivos

| Arquivo |
|---------|
| `apps/backend/scripts/migrate-invoice-paid-by.js` |
| `apps/backend/src/isp/clients/client-billing.service.ts` |
| `apps/backend/src/isp/clients/client-billing.controller.ts` |
| `apps/frontend/src/components/clients/InvoiceReceiptModal.tsx` |
| `apps/frontend/src/components/clients/ClientBillingTab.tsx` |
| `apps/frontend/src/lib/api.ts` |

---

## Correcao — Comprovante em Modal (04/06/2026)

- Comprovante abre em modal na propria pagina (nao mais em nova janela)
- Componente: `InvoiceReceiptModal.tsx`
- Impressao via `react-to-print` — botao Imprimir dentro do modal
- Fechar modal clicando em Fechar ou fora do modal
- Removido `InvoiceReceipt.ts` (`window.open`)

---

## Observacoes

- IDs de fatura e cliente sao **UUID** (string), nao inteiro
- Bloqueio reutiliza `suspendContract` — mesmo fluxo manual de suspensao
- Tolerancia 0 = bloqueia no dia seguinte ao vencimento (due_date < hoje)
