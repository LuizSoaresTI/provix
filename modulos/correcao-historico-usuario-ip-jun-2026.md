# Correcao — Historico do cliente: usuario e IP

**Data:** 05/06/2026  
**Status:** Corrigido e em producao

---

## Problema

Na aba **Historico** do cadastro do cliente (`/clientes/[id]`), acoes como **Fatura gerada** apareciam com:

- **Usuario:** `Sistema` (mesmo quando um usuario logado gerava a fatura)
- **IP:** `—` (vazio)

Outras acoes manuais (ex.: reativar contrato) ja registravam usuario e IP corretamente.

---

## Causa

Em `invoices.service.ts`, o log de geracao de fatura gravava `userName: 'Sistema'` de forma fixa e nao passava `ipAddress`, ignorando o usuario autenticado no JWT.

---

## Correcao

### Geracao de fatura

- `POST /api/isp/invoices/generate`
- `POST /api/isp/invoices/generate-batch`

Passam agora `userId`, `userName` (quando disponivel) e `ipAddress` via `getClientIp(req)`.

O nome do usuario e resolvido automaticamente em `activity_logs` a partir do `userId` na tabela `isp_users` quando o JWT nao traz o campo `name`.

### Baixa manual (aba Financeiro do cliente)

- `PATCH /api/isp/clients/:clientId/billing/:invoiceId/manual-pay`

Passa a gravar o IP do usuario que realizou a baixa.

### Pagamento de fatura (modulo Financeiro)

- `PATCH /api/isp/invoices/:id/pay`

Inclui `userName` do request no contexto do log.

### ActivityLogsService

- `userName` so cai em `Sistema` quando nao ha `userId` nem nome resolvido (acoes automaticas).

---

## Arquivos modificados

| Arquivo |
|---------|
| `apps/backend/src/isp/invoices/invoices.service.ts` |
| `apps/backend/src/isp/invoices/invoices.controller.ts` |
| `apps/backend/src/isp/clients/client-billing.service.ts` |
| `apps/backend/src/isp/clients/client-billing.controller.ts` |
| `apps/backend/src/isp/clients/activity-logs/activity-logs.service.ts` |

---

## Comportamento esperado apos a correcao

| Tipo de acao | Usuario | IP |
|--------------|---------|-----|
| Fatura gerada manualmente | Nome do usuario logado | IP publico do request |
| Baixa manual | Nome do usuario logado | IP publico do request |
| Bloqueio automatico (scheduler) | Sistema | — |
| Baixa automatica via gateway | Sistema | — |

Registros **anteriores** a correcao permanecem como estavam no banco (nao ha retroativo).

---

## Deploy

```bash
cd /var/www/provix
./deploy.sh backend
```

---

## Como validar

1. Gerar uma nova fatura em **Financeiro → Gerar** ou por contrato
2. Abrir o cliente → aba **Historico**
3. Confirmar que a linha **Fatura gerada** mostra o nome do usuario e o IP
