# Modulo 40 — Termo de Comodato (fase 1 de 3 — schema e replacement_value)

**Data de execucao:** 23/06/2026  
**Fase:** 1 de 3 da funcionalidade Termo de Comodato impresso (PDF)  
**Status:** Concluido

---

## Objetivo

Preparar o banco de dados e a logica de snapshot do valor de reposicao para o futuro Termo de Comodato, sem endpoints, telas de template ou geracao de PDF nesta etapa.

---

## O que foi implementado

### Migration v024

Script: `apps/backend/scripts/migrations/v024_termo_comodato_schema.js`

1. **`stock_products.model`** — VARCHAR(100) NULL apos `manufacturer`
2. **`contract_stock_items.replacement_value`** — DECIMAL(10,2) NULL apos `install_longitude`
3. **`comodato_templates`** — tabela com UNIQUE em `contract_type`, seed de 3 linhas (template_content NULL)

### Backend

- Entidades: `stock-product.entity.ts`, `contract-stock-item.entity.ts`, `comodato-template.entity.ts`
- DTOs de produto com campo `model` opcional
- `stock-products.service.ts` — CRUD com `model`
- `stock-movements.service.ts` — `instalar_cliente` grava `replacement_value` como snapshot de `stock_products.unit_price`

### Frontend

- `StockProductForm.tsx` — campo "Modelo" opcional ao lado de Fabricante
- `stock-api.ts` — tipos atualizados

---

## Entidade comodato_templates — local escolhido

Arquivo: `apps/backend/src/isp/stock/comodato-template.entity.ts` no **modulo Stock**.

**Justificativa:** o Termo de Comodato lista equipamentos de `contract_stock_items` / estoque; `replacement_value` e `model` foram adicionados nas tabelas do modulo de estoque. A fase 2 podera expor servico no Stock ou Contracts; a tabela vive no schema ISP junto ao estoque e vinculos de equipamento.

---

## Populamento automatico replacement_value

Na acao `instalar_cliente`:
- JOIN `stock_items` -> `stock_products` para obter `unit_price`
- Gravado uma vez no INSERT; nao recalculado depois
- Falha na busca: log via `Logger.warn`, instalacao prossegue com NULL

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/backend/scripts/migrations/v024_termo_comodato_schema.js` |
| `apps/backend/src/isp/stock/comodato-template.entity.ts` |
| `modulos/modulo-40-termo-comodato-schema.md` |

## Arquivos modificados

| Arquivo |
|---------|
| `apps/backend/src/isp/stock/stock-product.entity.ts` |
| `apps/backend/src/isp/stock/contract-stock-item.entity.ts` |
| `apps/backend/src/isp/stock/dto/create-stock-product.dto.ts` |
| `apps/backend/src/isp/stock/dto/update-stock-product.dto.ts` |
| `apps/backend/src/isp/stock/stock-products.service.ts` |
| `apps/backend/src/isp/stock/stock-movements.service.ts` |
| `apps/frontend/src/components/stock/StockProductForm.tsx` |
| `apps/frontend/src/lib/stock-api.ts` |

---

## Fases seguintes (concluidas)

| Fase | Modulo | Escopo | Status |
|------|--------|--------|--------|
| 2 | 41 | Backend — CRUD templates + HTML/PDF | Concluido |
| 3 | 42 | Frontend — editor + botao no contrato | Concluido |

Documentacao: `modulo-41-termo-comodato-backend.md`, `modulo-42-termo-comodato-frontend.md`

**Funcionalidade Termo de Comodato: CONCLUIDA (3 de 3).**

---

## Deploy

Migration aplicada em `provix_isp_bflink` e `provix_isp_superget` via VPS-APP. Deploy: `./deploy.sh all`.
