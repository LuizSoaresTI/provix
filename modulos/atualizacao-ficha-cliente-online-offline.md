# Ficha do cliente — Online/Offline na lista de contratos

**Data:** 22/08/2026  
**Ambito:** backend + frontend.

## Descricao

Na aba Contratos da ficha do cliente, cada linha mostra o badge **Online** (verde) ou **Offline** (cinza), consultando so o banco — sem chamada ao vivo ao NAS/OLT.

## Backend

`findByClient` agrega `is_online` em lote:

- `radius_nas`: `provix_radius.radacct` com `acctstoptime IS NULL`, `provider_slug = ?` e `RADIUS_ACCT_NOT_STALE_SQL` (3h, COALESCE acctupdatetime/acctstarttime)
- `mikrotik_api`: `pppoe_sessions` com `disconnected_at IS NULL` por `contract_id`

No maximo duas queries extras por lista (nao N+1).

## Frontend

Badge ao lado do status do contrato (`StatusBadge` online / inactive rotulado Offline).

## Arquivos

- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/frontend/src/app/(admin)/clientes/[id]/page.tsx`
- `modulos/atualizacao-ficha-cliente-online-offline.md`
