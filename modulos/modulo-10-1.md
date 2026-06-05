# Modulo 10.1 — Configuracoes da Empresa

**Status:** Implementado

---

## O que foi implementado

Centralizacao dos dados e imagens do provedor em `/configuracoes/empresa`, usados em documentos gerados pelo sistema (boleto PIX hibrido, comprovante de pagamento e futuros modulos).

### Backend

- Tabela `company_settings` por schema ISP (`provix_isp_{slug}`)
- Coluna `early_payment_discount` em `service_plans`
- Colunas `fine_percent` e `daily_interest_percent` em `internal_billing_config`
- Modulo `IspCompanyModule` com servico e controller
- Dados base do provedor continuam em `provix_core.providers` (compatibilidade)
- Upload de logos em `/var/www/provix/uploads/{slug}/empresa/`

### Frontend

- Pagina `/configuracoes/empresa` com tres secoes: dados, imagens e textos para documentos
- Link na sidebar em Configuracoes
- Redirect de `/financeiro/dados-empresa` para a nova pagina
- Comprovante de pagamento usa logo de impressao quando disponivel

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/backend/scripts/migrate-module-10-1.js` |
| `apps/backend/src/isp/company/isp-company.module.ts` |
| `apps/backend/src/isp/company/isp-company.service.ts` |
| `apps/backend/src/isp/company/isp-company.controller.ts` |
| `apps/backend/src/isp/company/dto/save-company-settings.dto.ts` |
| `apps/frontend/src/app/(admin)/configuracoes/empresa/page.tsx` |

## Arquivos modificados

| Arquivo |
|---------|
| `apps/backend/src/app.module.ts` |
| `apps/backend/src/isp/clients/clients.module.ts` |
| `apps/backend/src/isp/clients/client-billing.service.ts` |
| `apps/backend/src/isp/gateways/dto/save-internal-config.dto.ts` |
| `apps/backend/src/isp/gateways/internal/internal-billing.service.ts` |
| `apps/backend/src/isp/service-plans/dto/create-service-plan.dto.ts` |
| `apps/backend/src/isp/service-plans/dto/update-service-plan.dto.ts` |
| `apps/backend/src/isp/service-plans/service-plans.service.ts` |
| `apps/frontend/src/lib/api.ts` |
| `apps/frontend/src/components/layout/ProviderSidebar.tsx` |
| `apps/frontend/src/components/gateways/GatewayConfigModal.tsx` |
| `apps/frontend/src/components/service-plans/ServicePlanForm.tsx` |
| `apps/frontend/src/app/(admin)/financeiro/dados-empresa/page.tsx` |

---

## Endpoints

```
GET  /api/isp/company/settings       busca configuracoes da empresa
POST /api/isp/company/settings       salva configuracoes
POST /api/isp/company/logo           upload da logo principal
POST /api/isp/company/logo-print     upload da logo para impressao
```

---

## Migration

```bash
cd /var/www/provix/apps/backend
node scripts/migrate-module-10-1.js
```

---

## Deploy

```bash
cd /var/www/provix
./deploy.sh all
```
