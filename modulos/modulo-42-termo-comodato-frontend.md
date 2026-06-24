# Modulo 42 — Termo de Comodato (fase 3 de 3 — frontend)

**Data de execucao:** 24/06/2026  
**Fase:** 3 de 3 da funcionalidade Termo de Comodato impresso (PDF)  
**Status:** CONCLUIDO — funcionalidade Termo de Comodato finalizada

---

## Objetivo

Tela de edicao dos 3 templates de comodato e botao "Gerar Termo de Comodato" na pagina do contrato do cliente, consumindo os endpoints da fase 2 sem alterar backend.

---

## O que foi implementado

### Tela de edicao

- Rota: `/financeiro/contratos/comodato`
- Link em Financeiro > Modelos de Contrato (`/financeiro/contratos`)
- 3 abas: Residencial, Residencial + Comodato, Empresarial
- CKEditor via `ContractTemplateEditor` (reaproveitado sem alteracao)
- Painel `ComodatoVariablesHelper` (novo, sem alterar `VariablesHelper.tsx` legado)
- GET/PATCH `/isp/comodato-templates/:contractType`

### Botao no contrato

- Pagina: `/clientes/[id]/contratos/[contractId]`
- Botao "Gerar Termo de Comodato" ao lado de "Gerar Contrato"
- Habilitado somente se `GET /isp/contracts/:id/estoque` retorna `installed.length > 0`
- Desabilitado com tooltip quando sem equipamento ativo
- Preview via `openComodatoPreview` (HTML + Imprimir/Baixar PDF)
- Erros 400 exibem mensagem da API

### Lib API (`comodato-api.ts`)

| Funcao | Descricao |
|--------|-----------|
| `getComodatoTemplate(contractType)` | GET `/isp/comodato-templates/:contractType` |
| `saveComodatoTemplate(contractType, content)` | PATCH `/isp/comodato-templates/:contractType` |
| `openComodatoPreview(contractId)` | Nova janela com HTML + botoes Imprimir e Baixar PDF |
| `extractComodatoApiMessage(error)` | Mensagem 400 da API para o usuario |

Variaveis documentadas no painel: `provedor_nome`, `provedor_cnpj`, `provedor_endereco`, `cliente_nome`, `cliente_cpf_cnpj`, `contrato_numero`, `data_atual`, `cidade_data`, `lista_equipamentos`, `valor_total_equipamentos`.

---

## ContractTemplateEditor

**Reaproveitado** sem modificacao. Componente generico (`value` + `onChange` + `insertVariable` via ref), nao acoplado ao fluxo de planos.

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/frontend/src/lib/comodato-api.ts` |
| `apps/frontend/src/components/comodato/ComodatoVariablesHelper.tsx` |
| `apps/frontend/src/app/(admin)/financeiro/contratos/comodato/page.tsx` |
| `modulos/modulo-42-termo-comodato-frontend.md` |

## Arquivos modificados

| Arquivo |
|---------|
| `apps/frontend/src/app/(admin)/financeiro/contratos/page.tsx` |
| `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx` |

---

## Funcionalidade Termo de Comodato — resumo das 3 fases

| Fase | Modulo | Escopo |
|------|--------|--------|
| 1 | 40 | Schema, replacement_value, comodato_templates |
| 2 | 41 | Backend CRUD templates + HTML/PDF |
| 3 | 42 | Frontend editor + botao no contrato |

---

## Isolamento (regra critica)

- **Nao alterado:** backend, `templates.service.ts`, `contract-models.service.ts`, `ContractTemplateEditor.tsx`, `VariablesHelper.tsx`
- Endpoints da fase 2 apenas consumidos via `comodato-api.ts`

---

## Testes em producao (24/06/2026, bflink)

| Cenario | Resultado |
|---------|-----------|
| Contrato 2 sem equipamento (`GET .../estoque`) | `installed: 0` — botao desabilitado com tooltip |
| PATCH template `residencial` | Conteudo salvo via API |
| Item teste `BFLI-000006` no contrato 2 (suspenso) | `installed: 1` — botao habilitado |
| `GET .../comodato-html` | HTML com titulo, cliente e tabela de equipamentos |
| `GET .../comodato-pdf` | HTTP 200, PDF valido (~17 KB) |
| Reversao do item de teste | `installed: 0`; contratos 1 e 3 (equipamento real) nao alterados |

---

## Deploy

Rsync para VPS-APP (`187.77.237.188`) + `./deploy.sh frontend`.

`NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api` confirmado em `.env.local`.
