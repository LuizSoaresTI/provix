# Modulo 69 — PDF de cobranca Gateway Interno SaaS

**Data:** 29/06/2026  
**Status:** Implementado

---

## Descricao

PDF de cobranca estilo boleto para faturas `saas_invoices` do Gateway Interno do NOC. Nao e boleto bancario registrado — contem QR PIX, copia-e-cola e instrucoes de pagamento manual.

---

## Inspecao previa

### PdfService original

- Arquivo: `apps/backend/src/isp/contract-models/pdf.service.ts` (movido)
- Modulo: `ContractModelsModule` (`apps/backend/src/isp/contract-models/contract-models.module.ts`)

### Dados cadastrais do NOC para cabecalho

| Fonte | Campos disponiveis |
|-------|-------------------|
| `provix_core.saas_internal_billing_config` | `merchant_name`, `merchant_city`, `pix_key`, `pix_key_type` |
| Financeiro da Empresa (ISP) | Nao aplicavel ao NOC — e por provedor ISP |
| Tabela central NOC com CNPJ/endereco | **Nao encontrada** |

No PDF: CNPJ do NOC exibido quando `pix_key_type = 'cnpj'` (usa a propria chave PIX). Endereco completo do NOC nao existe em config — apenas cidade EMV.

### Provider (provedor cobrado)

Entidade `Provider`: `company_name`, `cnpj`, `slug` — carregados via relacao eager em `SaasInvoice.provider`.

---

## Parte A — PdfService compartilhado

| Arquivo | Acao |
|---------|------|
| `apps/backend/src/shared/pdf/pdf.service.ts` | Criado (conteudo identico ao original) |
| `apps/backend/src/shared/pdf/shared-pdf.module.ts` | Criado |
| `apps/backend/src/isp/contract-models/pdf.service.ts` | Removido |
| `contract-models.module.ts` | Importa `SharedPdfModule` |
| `contract-models.service.ts`, `comodato.service.ts`, `nfcom-danfe.service.ts`, `templates.service.ts` | Imports atualizados |
| `nfcom.module.ts` | Importa `SharedPdfModule` (remove provider duplicado) |

### Teste de regressao pos-extracao PdfService (29/06/2026)

| Fluxo | Ambiente | Evidencia |
|-------|----------|-----------|
| NFCom DANFE (`NfcomDanfeService.generatePdf`) | dev | XML real superget nfcom #32 exportado da producao → `/tmp/nfcom-danfe-regression-m69.pdf` — **33.342 bytes**, `%PDF-` valido |
| NFCom E2E (`NfcomService.downloadDanfe`) | **producao** (VPS-APP) | `superget` nfcom **#32** autorizada producao → `/tmp/nfcom-e2e-superget-32.pdf` — **69.396 bytes**, `%PDF-` valido |
| Comodato E2E (`ComodatoService.generatePdf`) | **producao** bflink | Contrato **#1** + seed sintetico v022/v024 (equipamento teste) → `/tmp/comodato-bflink-1.pdf` — **22.835 bytes**, `%PDF-` valido |
| SaaS cobranca (`SaasBillingPdfService`) | dev | Fatura teste → **38.648 bytes** (teste anterior) |

**Nota UUID bflink dev:** o schema `provix_isp_bflink` no servidor **dev** e dump legado (`contracts.id` char(36)) — fora do padrao atual (`INT UNSIGNED AUTO_INCREMENT` em `create-schema.js`). Producao bflink usa `INT UNSIGNED` corretamente. Nao e inconsistencia do codigo; e ambiente dev desatualizado.

**Dependencias Chromium no VPS-APP (producao):** `libnss3`, `libdrm2`, `libgbm1`, `libxcomposite1`, `libxdamage1`, `libxfixes3`, `libxkbcommon0`, `libxrandr2` — **instaladas**. `libatk1.0-0`, `libatk-bridge2.0-0`, `libcups2`, `libasound2` — **ausentes**, mas PDF NFCom e Comodato geraram com sucesso apos sync do backend (jun/2026). No dev essas libs foram instaladas manualmente durante o primeiro teste. `deploy.sh` nao instala pacotes apt — documentar para novos servidores.

**CNPJ NOC no PDF SaaS:** exibido apenas quando `pix_key_type = 'cnpj'`. Cadastro fiscal central do NOC — decisao pendente (Luiz).

---

## Parte B — Backend PDF SaaS

| Arquivo | Descricao |
|---------|-----------|
| `saas-internal-billing.service.ts` | Metodo `preparePixCharge()` extraido de `generatePix` |
| `saas-billing-pdf.service.ts` | `generateBoletoPdf()` — HTML + Puppeteer |
| `saas-internal-billing.controller.ts` | `GET /saas/invoices/:id/boleto-pdf` |
| `saas-internal-billing.module.ts` | Importa `SharedPdfModule` |

---

## Parte C — Frontend

- `/faturamento/[id]` — botao **Baixar PDF** (mesma condicao `canPay`)
- `saas-invoices-api.ts` — `downloadSaasInvoicePdf()`

---

## Teste endpoint SaaS (servidor dev)

```text
GET /api/saas/invoices/a1111111-.../boleto-pdf
HTTP 200 — 38648 bytes — PDF document, version 1.4, 1 page
Arquivo: /tmp/saas-fatura-test.pdf
```

**Dependencia de sistema:** `libnss3` e bibliotecas graficas para `@sparticuz/chromium` (instaladas no servidor dev para o teste).

---

## Arquivos criados/modificados

**Criados:** `shared/pdf/pdf.service.ts`, `shared/pdf/shared-pdf.module.ts`, `saas-billing-pdf.service.ts`, `modulos/modulo-69-pdf-gateway-interno.md`

**Modificados:** `saas-internal-billing.service.ts`, `saas-internal-billing.controller.ts`, `saas-internal-billing.module.ts`, `contract-models.module.ts`, imports em comodato/nfcom/templates, `faturamento/[id]/page.tsx`, `saas-invoices-api.ts`

**Removido:** `isp/contract-models/pdf.service.ts`
