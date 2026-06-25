# Modulo 53 — Permissao granular de Estoque (Frontend)

## Descricao

Frontend para respeitar permissoes `stock` (view/create/edit/delete) definidas no backend (modulo 52). O admin configura permissoes de estoque na tela de usuarios; o usuario logado ve apenas acoes permitidas, sem depender de erro 403 para descobrir bloqueios.

## O que foi implementado

### Gestao de permissoes (admin)
- `PermissionsModal.tsx`: modulo **Estoque** (`stock`, tipo CRUD) adicionado ao array `MODULES`, apos Rede.

### Permissoes do usuario logado
- `lib/permissions.ts`: tipos, `parseJwtPayload`, `resolveUserPermissions`, `hasModulePermission`, mensagem padrao de negacao.
- `LoginForm.tsx`: salva `permissions` do payload JWT em `localStorage` junto com `user` (backend envia no token, nao no corpo `data.user`).
- `useAuth.ts`: expoe `permissions` com fallback do JWT para sessoes antigas.
- `hooks/useStockPermission.ts`: `canView`, `canCreate`, `canEdit`, `canDelete`, `canRunAction(action)`.
- `types/index.ts`: `AuthUser` com campo opcional `permissions`.

### UI condicional
- **Sidebar** (`ProviderSidebar.tsx`): secao Estoque e links de relatorios/entrada filtrados por `stock.view` e `stock.create`.
- **Produtos** (`estoque/produtos/*`): botoes Novo/Editar/Inativar/Reativar conforme create/edit/delete; paginas novo/editar com gate de permissao.
- **Locais** (`estoque/locais/page.tsx`): mesmo padrao CRUD.
- **Entrada** (`estoque/entrada/page.tsx`): bloqueio se `!stock.create`.
- **Leitura Rapida** (`estoque/leitura/page.tsx` + `StockItemScanPanel.tsx`): gate de view; acoes do dropdown filtradas (`edit` para movimentacoes, `delete` para baixar).
- **Relatorios** (saldo, movimentacoes, pendentes): gate de `stock.view` na pagina (alem do menu).
- **Cliente/Contrato**: aba Equipamentos oculta sem `stock.view`; `ClientStockTab` e `ContractStockTab` exibem `StockAccessDenied`.

### Erro 403 remanescente
- `company-finance-utils.ts` (`extractError`): HTTP 403 retorna mensagem clara para o usuario refazer login se necessario.

## Arquivos criados

- `apps/frontend/src/lib/permissions.ts`
- `apps/frontend/src/hooks/useStockPermission.ts`
- `apps/frontend/src/components/stock/StockAccessDenied.tsx`

## Arquivos modificados

- `apps/frontend/src/components/users/PermissionsModal.tsx`
- `apps/frontend/src/components/auth/LoginForm.tsx`
- `apps/frontend/src/hooks/useAuth.ts`
- `apps/frontend/src/types/index.ts`
- `apps/frontend/src/components/layout/ProviderSidebar.tsx`
- `apps/frontend/src/lib/company-finance-utils.ts`
- `apps/frontend/src/components/stock/StockItemScanPanel.tsx`
- `apps/frontend/src/app/(admin)/estoque/produtos/page.tsx`
- `apps/frontend/src/app/(admin)/estoque/produtos/novo/page.tsx`
- `apps/frontend/src/app/(admin)/estoque/produtos/[id]/editar/page.tsx`
- `apps/frontend/src/app/(admin)/estoque/locais/page.tsx`
- `apps/frontend/src/app/(admin)/estoque/entrada/page.tsx`
- `apps/frontend/src/app/(admin)/estoque/leitura/page.tsx`
- `apps/frontend/src/app/(admin)/estoque/relatorios/saldo/page.tsx`
- `apps/frontend/src/app/(admin)/estoque/relatorios/movimentacoes/page.tsx`
- `apps/frontend/src/app/(admin)/estoque/relatorios/pendentes-recolhimento/page.tsx`
- `apps/frontend/src/components/clients/ClientStockTab.tsx`
- `apps/frontend/src/components/contracts/ContractStockTab.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/page.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`

## Endpoints

Nenhum endpoint criado ou alterado neste modulo (somente frontend).

## Observacoes

- Permissoes no JWT so atualizam apos novo login.
- Sessao antiga sem `permissions` no `localStorage`: `useAuth` tenta ler do token; se ausente, todas as acoes de estoque ficam bloqueadas ate relogar.
- Admin com `permissions = NULL` no banco recebe defaults completos no JWT (modulo 52).
- Reativar produto/local usa `stock.edit`; inativar usa `stock.delete`.
