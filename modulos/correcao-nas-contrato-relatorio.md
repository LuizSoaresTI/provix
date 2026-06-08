# Correcao — NAS no contrato e relatorio de ativacoes

## Problema

No relatorio **Ativacoes de Contratos** e na ficha do contrato, a coluna/campo NAS aparecia como `—`, mesmo com cliente conectado.

## Causa raiz (investigado em producao — bflink)

Existiam **dois contratos** para o mesmo login `luiznoc`:

| id | status    | nas_id | pop_id |
|----|-----------|--------|--------|
| 1  | cancelled | 1      | 1      |
| 2  | active    | NULL   | NULL   |

O contrato **ativo** (id=2) foi criado pela tela `/contratos/novo`, que **nao tinha campos POP/NAS**. O `nas_id=1` que Luiz viu no banco era do contrato **cancelado** (id=1).

O Mikrotik funcionava porque `getNasForContract` usa fallback pelo POP/primeiro NAS. O relatorio so lia `contracts.nas_id` direto — por isso `—`.

## O que foi implementado

### Backend

- **`contract-nas-name.sql.ts`** — expressao SQL `COALESCE` que resolve o nome do NAS por:
  1. `nas_id` direto no contrato
  2. primeiro NAS ativo do POP
  3. ultima sessao PPPoE do contrato
- **`contracts.service.ts`** — queries `findOne`, `findAll`, `findByClient` usam a expressao; ao sincronizar Mikrotik, grava `nas_id`/`pop_id` no contrato se estiverem vazios (`persistResolvedNas`)
- **`reports.service.ts`** — relatorios `contratoAtivacoes` e `clientesIpFixo` usam a mesma resolucao
- **`update-contract.dto.ts`** — aceita `popId` e `nasId` na edicao

### Frontend

- **`contratos/novo`** — campos POP e NAS obrigatorios (igual `clientes/novo`)
- **`clientes/novo`** — POP e NAS obrigatorios no formulario
- **Ficha do contrato** — exibe POP e NAS separados com nome resolvido

### Dados em producao

- Contrato id=2 atualizado: `pop_id=1`, `nas_id=1`

## Arquivos modificados

- `apps/backend/src/isp/common/contract-nas-name.sql.ts` (novo)
- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/backend/src/isp/contracts/dto/update-contract.dto.ts`
- `apps/backend/src/isp/reports/reports.service.ts`
- `apps/frontend/src/app/(admin)/contratos/novo/page.tsx`
- `apps/frontend/src/app/(admin)/clientes/novo/page.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`

## Deploy

- Servidor: `45.169.83.155`
- `./deploy.sh all` — concluido com sucesso

## Observacoes

- Novos contratos criados em `/contratos/novo` agora exigem POP e NAS
- Contratos antigos sem `nas_id` passam a exibir o nome via fallback (sessao PPPoE ou POP)
- Ao ativar/sincronizar Mikrotik, o sistema preenche `nas_id`/`pop_id` automaticamente se estiverem vazios
