# Módulo Ocorrências + Ordem de Serviço

**Data:** 04/06/2026

---

## Hierarquia

```
Ocorrência (atendimento)
  └── Ordem de Serviço (opcional — equipe no campo)
```

---

## Banco de dados

| Tabela | Descrição |
|--------|-----------|
| `occurrences` | Registro do atendimento (`contract_id` CHAR(36)) |
| `occurrence_service_orders` | OS vinculada à ocorrência (não confunde com `service_orders` legada de instalação) |

**Migration:** `apps/backend/scripts/migrate-occurrences.js`

**Números:**
- Ocorrência: `YYMMDDHHMMSS` (ex: `260604150100`)
- OS: sequencial `100001`, `100002`…

---

## Backend (`apps/backend/src/isp/occurrences/`)

- `OccurrencesController` — `/api/isp/contracts/:contractId/occurrences`
- `OccurrenceServiceOrdersController` — `/api/isp/occurrences/:occurrenceId/service-orders`

### Endpoints

```
GET  .../occurrences/contract-data
GET  .../occurrences
GET  .../occurrences/:id
POST .../occurrences
PATCH .../occurrences/:id

GET  .../occurrences/:occId/service-orders
GET  .../service-orders/:id
GET  .../service-orders/:id/pdf
POST .../service-orders
PATCH .../service-orders/:id
```

---

## Frontend

- Aba **Ocorrências** no contrato (antes "Ordens de Serviço")
- `ContractOccurrencesTab` — listagem, modal nova ocorrência, detalhe, OS, impressão
- `occurrences-api.ts`
- `ServiceOrderPrint.ts` — HTML A4 + `window.print()`

---

## Deploy

```bash
cd /var/www/provix/apps/backend
node scripts/migrate-occurrences.js
npm run build
cd ../frontend && npm run build
pm2 restart provix-backend provix-frontend && pm2 save
```

---

## Observação

A tabela legada `service_orders` (instalação automática ao criar contrato) permanece inalterada. OS de ocorrências usam `occurrence_service_orders`.
