# Modulo 41 — Termo de Comodato (fase 2 de 3 — backend templates e PDF)

**Data de execucao:** 24/06/2026  
**Fase:** 2 de 3 da funcionalidade Termo de Comodato impresso (PDF)  
**Status:** Concluido

---

## Objetivo

Expor endpoints de CRUD do template de comodato (edicao de conteudo das 3 linhas fixas) e geracao de HTML/PDF do Termo de Comodato, com variaveis e lista de equipamentos do contrato, sem alterar modulos concluidos (templates.service, contract-models) e sem tela de frontend nesta etapa.

---

## O que foi implementado

### Modulo ComodatoModule

Pasta: `apps/backend/src/isp/comodato/`

| Arquivo | Funcao |
|---------|--------|
| `comodato.module.ts` | Registro do modulo; importa `ContractModelsModule` apenas para `PdfService` |
| `comodato.service.ts` | CRUD de templates, montagem de variaveis, `fillTemplate`, geracao HTML/PDF |
| `comodato.controller.ts` | 5 endpoints REST |
| `dto/update-comodato-template.dto.ts` | Body do PATCH |
| `comodato.constants.ts` | ENUM dos 3 tipos de contrato |

Registrado em `apps/backend/src/app.module.ts`.

### Endpoints

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/isp/comodato-templates` | Lista as 3 linhas |
| GET | `/api/isp/comodato-templates/:contractType` | Uma linha por tipo |
| PATCH | `/api/isp/comodato-templates/:contractType` | Atualiza `template_content` |
| GET | `/api/isp/contracts/:contractId/comodato-html` | HTML final para preview |
| GET | `/api/isp/contracts/:contractId/comodato-pdf` | PDF via `PdfService.htmlToPdf` |

### Variaveis suportadas

- `provedor_nome`, `provedor_cnpj`, `provedor_endereco` (query propria em `provix_core.providers`)
- `cliente_nome`, `cliente_cpf_cnpj`
- `contrato_numero`, `data_atual`, `cidade_data`
- `lista_equipamentos` — tabela HTML com equipamentos ativos (`removed_at IS NULL`)
- `valor_total_equipamentos` — soma de `replacement_value` formatada em BRL

Moeda: `toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })`.

### Regras de negocio

- Sem equipamento ativo no contrato: HTTP 400 — "Este contrato nao possui equipamento em comodato vinculado."
- Template NULL ou vazio para o `contracts.type`: HTTP 400 — "Nao ha modelo de Termo de Comodato cadastrado para contratos do tipo [tipo]."
- `contractType` invalido no PATCH/GET: HTTP 400 com mensagem clara
- Selecao de template: `contracts.type` = `comodato_templates.contract_type` (residencial, residencial_comodato, empresarial)

---

## Isolamento (regra critica)

- **Nao modificados:** `templates.service.ts`, `contract-models.service.ts`, `pdf.service.ts`
- **Reutilizado sem alteracao:** `PdfService.htmlToPdf` via `ContractModelsModule`
- Implementacao de variaveis e `fillTemplate` propria em `ComodatoService`

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/backend/src/isp/comodato/comodato.module.ts` |
| `apps/backend/src/isp/comodato/comodato.service.ts` |
| `apps/backend/src/isp/comodato/comodato.controller.ts` |
| `apps/backend/src/isp/comodato/comodato.constants.ts` |
| `apps/backend/src/isp/comodato/dto/update-comodato-template.dto.ts` |
| `modulos/modulo-41-termo-comodato-backend.md` |

## Arquivos modificados

| Arquivo |
|---------|
| `apps/backend/src/app.module.ts` |

---

## Fase 3 (concluida — modulo 42)

Implementada em `modulos/modulo-42-termo-comodato-frontend.md`:

- Tela `/financeiro/contratos/comodato` (editor dos 3 templates)
- Botao "Gerar Termo de Comodato" na pagina do contrato do cliente
- Lib `comodato-api.ts` consumindo os endpoints desta fase

**Funcionalidade Termo de Comodato: CONCLUIDA (3 de 3).**

---

## Deploy

`./deploy.sh backend` apos build. Rsync para VPS-APP (`187.77.237.188`) + deploy em producao.

### Testes em producao (24/06/2026)

- CRUD templates: GET lista, GET por tipo, PATCH dos 3 tipos, 400 em tipo invalido (`rural`)
- HTML contrato 2 com equipamento de teste `BFLI-000005`: variaveis substituidas, tabela com `R$ 99,90`, valor total `R$ 99,90`
- PDF contrato 2: HTTP 200, arquivo PDF valido (~21 KB) via `htmlToPdf`
- Erro sem equipamento: HTTP 400 mensagem esperada
- Equipamento real dos contratos 1 e 3 nao foi alterado; item de teste revertido (baixado)

**Infra:** na VPS-APP foi necessario instalar `libnss3` e dependencias do Chromium para o PDF (mesma stack do modulo 7).

