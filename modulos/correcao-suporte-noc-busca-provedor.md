# Correcao — Busca na tela /suporte (Modulo 79)

## Problema

Ao buscar pelo slug do provedor (ex: `bflink`), a correcao anterior listava todos os clientes daquele provedor. Isso confundia o cadastro interno de clientes com o objetivo da busca: abrir o **portal do provedor** (`/{slug}/central`).

## Correcao aplicada

### Backend

- `GET /api/super-admin/support/clients/search?q=` passa a retornar objeto com duas listas:
  - `providers[]` — slug/nome do provedor correspondente
  - `clients[]` — clientes encontrados por nome, CPF/CNPJ ou telefone (cross-provider)
- Removida a logica que listava todos os clientes quando o termo batia com o provedor.

### Frontend

- Secao **Portais do provedor** — botao "Abrir portal" abre `/{slug}/central/login` em nova aba.
- Secao **Clientes — acesso auditado** — fluxo de impersonation (modal com motivo) inalterado.

## Arquivos modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/super-admin/noc-support/noc-support.service.ts` | Metodo `search()` com `providers` + `clients` |
| `apps/backend/src/super-admin/noc-support/noc-support.controller.ts` | Chama `search()` |
| `apps/frontend/src/lib/noc-support-api.ts` | Tipos e `searchNocSupport()` |
| `apps/frontend/src/app/(admin)/suporte/page.tsx` | UI com duas secoes |

## Observacao

O acesso auditado (impersonation) continua exigindo selecionar um **cliente** especifico. Buscar pelo slug do provedor apenas abre a tela de login do portal daquele ISP.
