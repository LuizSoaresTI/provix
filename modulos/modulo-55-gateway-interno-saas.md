# Modulo 55 — Gateway Interno SaaS (Super Admin)

**Status:** Concluido  
**Atualizado em:** 25/06/2026

---

## Descricao

Gateway Interno do NOC para cobranca dos provedores via `saas_invoices`, com PIX estatico (BR Code EMV) gerado localmente a partir de chave fixa do NOC, sem integracao bancaria. Reaproveita `generatePixPayload` de `pix-emv.util.ts` (modulo 9.4).

---

## Banco de dados

### Migration `v027_saas_internal_billing_config.js`

Tabela em `provix_core` (config unica, maximo 1 linha):

| Coluna | Tipo |
|--------|------|
| id | INT UNSIGNED AUTO_INCREMENT PRIMARY KEY |
| pix_key | VARCHAR(255) |
| pix_key_type | VARCHAR(20) — cpf, cnpj, email, telefone, aleatoria |
| merchant_name | VARCHAR(25) |
| merchant_city | VARCHAR(15) |
| created_at, updated_at | DATETIME |

```bash
cd apps/backend
node scripts/migrations/v027_saas_internal_billing_config.js
```

**Nao altera** `saas_invoices` — payload PIX gerado em runtime, sem persistencia.

---

## Backend — arquivos

### Criados

| Arquivo |
|---------|
| `apps/backend/scripts/migrations/v027_saas_internal_billing_config.js` |
| `apps/backend/src/saas/internal-billing/saas-internal-billing.module.ts` |
| `apps/backend/src/saas/internal-billing/saas-internal-billing.service.ts` |
| `apps/backend/src/saas/internal-billing/saas-internal-billing.controller.ts` |
| `apps/backend/src/saas/internal-billing/dto/save-saas-billing-config.dto.ts` |

### Modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/app.module.ts` | import `SaasInternalBillingModule` |

### Estrutura

Modulo separado `saas/internal-billing/` (nao embutido em `saas-invoices`) porque:
- Escopo `provix_core` vs faturas SaaS em TypeORM
- Endpoints restritos a `super_admin` (diferente de `saas/invoices` aberto a JWT generico)
- Espelha o padrao `isp/gateways/internal/` do provedor, em camada NOC

### Endpoints (super_admin)

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/saas/billing-config` | Busca config do NOC |
| POST | `/api/saas/billing-config` | Upsert da config |
| GET | `/api/saas/invoices/:id/pix` | Gera payload + QR (runtime) |

---

## Frontend — arquivos

| Arquivo | Alteracao |
|---------|-----------|
| `apps/frontend/src/lib/saas-invoices-api.ts` | `getSaasBillingConfig`, `saveSaasBillingConfig`, `getSaasInvoicePix` |
| `apps/frontend/src/app/(admin)/faturamento/configuracoes/page.tsx` | Formulario de config |
| `apps/frontend/src/app/(admin)/faturamento/page.tsx` | Botao "Configurar Gateway Interno" |
| `apps/frontend/src/app/(admin)/faturamento/[id]/page.tsx` | Botao "Ver PIX" + modal QR/copia-e-cola |

---

## Observacoes

- `pix-emv.util.ts` e `internal-billing.service.ts` do ISP **nao foram alterados**
- Tipos de chave no form: telefone/aleatoria mapeados para phone/evp no EMV
- Erro se config ausente: "Gateway Interno do NOC ainda nao foi configurado"
- Baixa de fatura SaaS continua manual via `PATCH /saas/invoices/:id/pay`

---

## Deploy

```bash
cd /var/www/provix
./deploy.sh all
```
