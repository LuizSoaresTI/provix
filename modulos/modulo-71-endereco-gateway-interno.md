# Modulo 71 — Endereco do NOC no PDF do Gateway Interno

**Data:** 30/06/2026  
**Tipo:** Incremento no modulo 69 (PDF Gateway Interno SaaS)  
**Status:** Implementado

---

## Contexto

O PDF de cobranca SaaS exibia CNPJ no cabecalho apenas quando `pix_key_type = 'cnpj'`. Com chave e-mail/telefone, o cabecalho ficava sem identificacao fiscal do NOC.

**Decisao (Luiz):** o NOC ainda nao possui CNPJ — cadastro fiscal completo **adiado**. Por ora, apenas campo de **endereco** na config existente (`saas_internal_billing_config`), para o cabecalho mostrar nome + endereco (quando preenchido), sem exigir CNPJ.

---

## Banco de dados

- Migration **v034**: `apps/backend/scripts/migrations/v034_saas_billing_merchant_address.js`
- Coluna: `merchant_address` VARCHAR(255) NULL em `provix_core.saas_internal_billing_config`
- Nenhuma migration existente alterada; nenhuma tabela nova de dados fiscais

---

## Backend

| Arquivo | Alteracao |
|---------|-----------|
| `dto/save-saas-billing-config.dto.ts` | `merchant_address` opcional (max 255) |
| `saas-internal-billing.service.ts` | SELECT/INSERT/UPDATE + retorno em `preparePixCharge` |
| `saas-billing-pdf.service.ts` | Linha de endereco no cabecalho HTML, abaixo do nome, omitida se vazio |

---

## Frontend

- `/faturamento/configuracoes` — campo "Endereco do NOC (opcional)" (`merchant_address`)

---

## Arquivos criados/modificados

**Criados:** `v034_saas_billing_merchant_address.js`, `modulos/modulo-71-endereco-gateway-interno.md`

**Modificados:** `save-saas-billing-config.dto.ts`, `saas-internal-billing.service.ts`, `saas-billing-pdf.service.ts`, `faturamento/configuracoes/page.tsx`

---

## Evidencia de teste (srv-dev — 30/06/2026)

Config atualizada com `merchant_address = "Rua Teste Modulo 71, 100 - Centro - Natal/RN"`.

Fatura pending `bflink` — `GET` via `SaasBillingPdfService.generateBoletoPdf`:

```text
CONFIG_MERCHANT_ADDRESS: Rua Teste Modulo 71, 100 - Centro - Natal/RN
PDF: /tmp/saas-boleto-m71-endereco.pdf — 39.023 bytes — %PDF- valido
HTML cabecalho:
  <h1>PROVIX NOC</h1>
  <p>Rua Teste Modulo 71, 100 - Centro - Natal/RN</p>
  <p>NATAL</p>
```

Endereco exibido abaixo do nome do NOC; omitido quando campo vazio.
