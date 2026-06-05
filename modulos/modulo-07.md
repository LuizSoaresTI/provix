# Modulo 07 — Contrato PDF com CKEditor (por plano)

**Status:** Concluido  
**Atualizado em:** 04/06/2026

---

## O que foi implementado

Sistema de modelos de contrato **vinculados ao plano de servico** (`service_plans.contract_template`), com editor **CKEditor 5** para o admin e geracao de contrato preenchido para o operador (visualizar, imprimir, baixar PDF).

### Fluxo

```
Admin → Configuracoes → Planos → Modelo de Contrato → edita no CKEditor → salva

Operador → Contrato do cliente → Gerar Contrato → visualiza preenchido → Imprimir ou Baixar PDF
```

### Banco de dados

- Coluna `contract_template` (LONGTEXT) em `service_plans` de cada schema `provix_isp_{slug}`
- Migration: `apps/backend/scripts/migrate-module-07.js`

### Backend

- `TemplatesService` — busca/salva template do plano, preenche variaveis, gera HTML e PDF
- `TemplatesController` — endpoints REST
- Reutiliza `PdfService` existente (`puppeteer-core` + `@sparticuz/chromium`) — **nao** instala `puppeteer` completo

### Frontend

- `/financeiro/contratos` — listagem de modelos por plano (+ modelos legados)
- `/financeiro/contratos/plano/:planId` — editor CKEditor + painel de variaveis
- Botao **Gerar Contrato** na tela do contrato do cliente (modal + preview em nova janela)
- Menu Financeiro: **Modelos de Contrato** (`/financeiro/contratos`)

### Compatibilidade

O modulo anterior (`contract_models` + `/financeiro/contratos`) permanece funcional para modelos legados. O novo fluxo usa template **por plano**.

---

## Variaveis dinamicas

Use no editor entre chaves duplas. O sistema substitui ao gerar o contrato.

### Provedor
`{{provedor_nome}}`, `{{provedor_nome_fantasia}}`, `{{provedor_cnpj}}`, `{{provedor_telefone}}`, `{{provedor_whatsapp}}`, `{{provedor_email}}`, `{{provedor_endereco}}`, `{{provedor_cidade}}`, `{{provedor_estado}}`, `{{provedor_cep}}`

### Cliente
`{{cliente_nome}}`, `{{cliente_cpf_cnpj}}`, `{{cliente_rg}}`, `{{cliente_email}}`, `{{cliente_telefone}}`, `{{cliente_endereco}}`, `{{cliente_numero}}`, `{{cliente_complemento}}`, `{{cliente_bairro}}`, `{{cliente_cidade}}`, `{{cliente_estado}}`, `{{cliente_cep}}`, `{{cliente_ponto_referencia}}`

### Contrato
`{{contrato_numero}}`, `{{contrato_data_inicio}}`, `{{contrato_data_fim}}`, `{{contrato_data_instalacao}}`, `{{contrato_status}}`, `{{contrato_tipo}}`

### Plano
`{{plano_nome}}`, `{{plano_valor}}`, `{{plano_valor_por_extenso}}`, `{{plano_download}}`, `{{plano_upload}}`, `{{plano_vencimento}}`

### Tecnico
`{{pppoe_login}}`, `{{pppoe_senha}}`, `{{nas_nome}}`

### Data e hora
`{{data_atual}}`, `{{hora_atual}}`, `{{data_extenso}}`, `{{cidade_data}}`

---

## Endpoints

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/isp/plans/:planId/template` | Busca modelo do plano |
| POST | `/api/isp/plans/:planId/template` | Salva modelo (body: `{ template }`) |
| GET | `/api/isp/contracts/:contractId/contract-html` | HTML preenchido |
| GET | `/api/isp/contracts/:contractId/contract-pdf` | Download PDF |

IDs de plano e contrato sao **UUID** (`CHAR(36)`).

---

## Arquivos criados

### Backend
- `apps/backend/scripts/migrate-module-07.js`
- `apps/backend/src/isp/contracts/templates/templates.service.ts`
- `apps/backend/src/isp/contracts/templates/templates.controller.ts`

### Frontend
- `apps/frontend/src/lib/contract-templates-api.ts`
- `apps/frontend/src/components/contracts/ContractTemplateEditor.tsx`
- `apps/frontend/src/app/(admin)/financeiro/contratos/plano/[planId]/page.tsx`
- `apps/frontend/src/app/(admin)/financeiro/contratos/page.tsx` (atualizado)

---

## Arquivos modificados

- `apps/backend/src/isp/contracts/contracts.module.ts`
- `apps/backend/src/isp/contract-models/contract-models.module.ts` (exporta `PdfService`)
- `apps/frontend/package.json` (CKEditor)
- `apps/frontend/src/app/(admin)/configuracoes/planos/page.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`

---

## Como usar o CKEditor

1. Acesse **Financeiro → Modelos de Contrato** (`/financeiro/contratos`)
2. No plano desejado, clique em **Editar modelo**
3. Monte o texto no editor; clique nas variaveis do painel lateral para inserir no cursor
4. **Salvar Modelo**
5. No contrato do cliente, **Gerar Contrato → Visualizar**; use **Imprimir** ou **Baixar PDF**

---

## Deploy

```bash
cd /var/www/provix/apps/backend
node scripts/migrate-module-07.js

cd /var/www/provix/apps/frontend
npm install @ckeditor/ckeditor5-build-classic --legacy-peer-deps

cd /var/www/provix
./deploy.sh all
```

---

## Observacoes

- PDF via `puppeteer-core` + `@sparticuz/chromium` (ja presente no projeto)
- `{{plano_valor_por_extenso}}` usa formato numerico simples (ex.: `89,90`) — extenso por extenso completo pode ser evolucao futura
- Dados do provedor vem de `provix_core.providers` (mesmos campos de Dados da Empresa)

---

## Correcao CKEditor (04/06/2026)

### Problema

- Console: `toolbarview-item-unavailable` para `underline` e `alignment`
- Ao clicar em variavel: `Iterator value { is not an entry object` em `insertText`

### Causa

- Build `@ckeditor/ckeditor5-build-classic` nao inclui plugins Underline nem Alignment
- `writer.insertText(pos, variable)` usava ordem invertida — assinatura correta: `insertText(text, position)`

### Arquivo modificado

- `apps/frontend/src/components/contracts/ContractTemplateEditor.tsx`
  - Toolbar ajustada para itens disponiveis no build classic
  - `insertText(variable, pos)` + focus no editor apos inserir
