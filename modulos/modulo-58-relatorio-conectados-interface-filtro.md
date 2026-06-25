# Modulo 58 — Relatorio Conectados: interface PPPoE e filtro online/offline

**Data:** 25/06/2026  
**Status:** Concluido  
**Ambiente:** VPS-APP `187.77.237.188`

---

## Descricao

Aprimoramento do relatorio **Clientes Conectados por NAS** com:

1. Coluna **Interface** (interface PPPoE do Mikrotik)
2. Filtro **Online / Offline / Todos**
3. Coluna **Status** visivel apenas no filtro **Todos**

Modulos 56 (dashboard) e 57 (job sync) **nao alterados** na logica de leitura/contagem — apenas captura de `interface_name` no sync (modulo 57).

---

## Inspecao previa (producao)

### `DESCRIBE pppoe_sessions` (SuperGet)

- Coluna `interface` **ja existia** — armazena **MAC** (`caller-id`), nao a interface PPPoE
- Criada migration **v028** com coluna nova `interface_name VARCHAR(100) NULL`

### Campo de interface no Mikrotik

`/ppp/active/print` **nao retorna** campo `interface` neste RouterOS.

Interface obtida via `/interface/print` (tipo `pppoe-in`), nome no formato:

```
<pppoe-{login}>
```

Exemplo real SuperGet: `<pppoe-arthurcasanc>`

---

## Tarefa 1 — Captura e persistencia

| Arquivo | Alteracao |
|---------|-----------|
| `v028_pppoe_sessions_interface_name.js` | Migration `interface_name` |
| `mikrotik.service.ts` | `listActivePppoeSessions()` mapeia pppoe-in → login |
| `pppoe.service.ts` | `upsertActiveSession()` persiste `interface_name` |
| `create-schema.js` | Coluna em novos schemas |

---

## Tarefa 2 — Backend relatorio

`clientesConectadosPorNas(slug, nasId?, status?)`

| status | Comportamento |
|--------|---------------|
| `online` (default) | Sessoes abertas — igual ao relatorio anterior + interface |
| `offline` | Contratos ativos sem sessao aberta no NAS |
| `todos` | Uniao com coluna `connection_status` Online/Offline |

Endpoint: `GET /isp/reports/tecnico/clientes-conectados?status=online|offline|todos&nas_id=`

Sem parametro `status` → **online** (comportamento legado).

---

## Tarefa 3 — Frontend

| Arquivo | Alteracao |
|---------|-----------|
| `report-config.ts` | Colunas Interface/Status, `statusOptions`, `defaultStatus: 'online'` |
| `ReportView.tsx` | `defaultStatus`, `showWhenStatus` em colunas, badge Online/Offline |

Padrao reaproveitavel: `defaultStatus` + `showWhenStatus` em `ReportColumn` para outros relatorios.

---

## Arquivos

### Criados

- `apps/backend/scripts/migrations/v028_pppoe_sessions_interface_name.js`
- `modulos/modulo-58-relatorio-conectados-interface-filtro.md`

### Modificados

- `apps/backend/src/isp/nas/mikrotik.service.ts`
- `apps/backend/src/isp/pppoe/pppoe.service.ts`
- `apps/backend/src/isp/reports/reports.service.ts`
- `apps/backend/src/isp/reports/reports.controller.ts`
- `apps/frontend/src/lib/report-config.ts`
- `apps/frontend/src/components/reports/ReportView.tsx`
- `apps/backend/scripts/migrations/lib/create-schema.js`

---

## Deploy

```bash
node apps/backend/scripts/migrations/v028_pppoe_sessions_interface_name.js --all
./deploy.sh all   # na VPS-APP
```

Apos deploy: executar sync PPPoE manual para popular `interface_name` nas sessoes existentes.

---

*Provix — Modulo 58 — 25/06/2026*
