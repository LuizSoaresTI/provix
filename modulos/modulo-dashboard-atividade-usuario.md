# Dashboard — Usuario na Atividade Recente

## O que foi implementado

- Painel **Atividade Recente** do dashboard do provedor exibe quem executou cada acao (`por {usuario} · {tempo}`).
- Provisionamento e remocao de ONU passam a registrar o usuario logado via `ActivityLogsService` (antes gravava `'Sistema'` fixo).

## Arquivos modificados

- `apps/frontend/src/components/dashboard/ProviderDashboard.tsx`
- `apps/backend/src/isp/olt/onu.service.ts`
- `apps/backend/src/isp/olt/onu.controller.ts`
- `apps/backend/src/isp/olt/olt.module.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`

## Endpoints

Nenhum endpoint novo. O existente `GET /api/isp/dashboard/activity` ja retornava `user_name`; o frontend passou a exibir o campo.

## Observacao

Registros antigos de ONU continuam com `user_name = 'Sistema'`. Novas acoes passam a mostrar o usuario correto.
