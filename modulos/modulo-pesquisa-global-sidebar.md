# Modulo — Pesquisa Global na Sidebar

**Data:** 08/06/2026  
**Status:** Concluido

---

## O que foi implementado

Caixa de pesquisa global na sidebar do provedor, abaixo das iniciais do provedor, com busca em tempo real (debounce 300ms) no banco de dados.

### Campos pesquisados

- Nome do cliente
- Telefone
- CPF/CNPJ
- Login PPPoE
- ID do contrato (quando o termo e numerico com 2+ digitos)

### Comportamento

- Minimo 2 caracteres para buscar
- Maximo 8 resultados
- Dropdown fecha com ESC ou clique fora
- Clique no resultado navega para `/clientes/{client_id}`
- Clientes cancelados (`status = cancelled`) sao excluidos

---

## Endpoints

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/isp/search?q=termo` | Busca global — min 2 caracteres, max 8 resultados |

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/backend/src/isp/clients/search.controller.ts` |
| `apps/frontend/src/components/layout/GlobalSearch.tsx` |

## Arquivos modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/isp/clients/clients.service.ts` | metodo `globalSearch()` |
| `apps/backend/src/isp/clients/clients.module.ts` | registra `SearchController` |
| `apps/frontend/src/lib/api.ts` | helper `globalSearch()` |
| `apps/frontend/src/components/layout/ProviderSidebar.tsx` | componente na sidebar |

---

## Correcao — dropdown abre para a direita (08/06/2026)

- Dropdown posicionado com `left: calc(100% + 8px)` e `top: 0` (sobre o conteudo principal)
- Sidebar com `overflow: visible`; scroll apenas no `<nav>`
- Container do `GlobalSearch` com `zIndex: 100`

## Observacoes

- Filtro de clientes usa `status != 'cancelled'` (tabela `clients` nao possui coluna `active`)
- Icones via `lucide-react` (padrao da sidebar admin)
- `providerSlug` vem do JWT via `@ProviderSlug()`

---

## Validacao

1. Menos de 2 caracteres — nao busca
2. Nome parcial — retorna clientes correspondentes
3. Termo numerico (ex.: `12`) — inclui contrato com esse ID
4. Telefone parcial — retorna cliente
5. Login PPPoE — retorna cliente
6. Clique no resultado — navega para ficha do cliente
7. ESC — fecha dropdown
8. Clique fora — fecha dropdown
