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
- `ClientOccurrencesController` — `/api/isp/clients/:clientId/occurrences`
- `OccurrenceServiceOrdersController` — `/api/isp/occurrences/:occurrenceId/service-orders`

### Endpoints

```
GET  /api/isp/clients/:clientId/occurrences          lista ocorrencias do cliente (todos contratos)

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

- Aba **Ocorrencias** no cadastro do cliente (`/clientes/[id]`)
- `ClientOccurrencesTab` — listagem com coluna Contrato, modal nova ocorrencia com select de contrato, detalhe, OS, impressao
- `ContractOccurrencesTab` — mantido no codigo (nao usado na UI do contrato)
- `occurrences-api.ts` — inclui `getClientOccurrences`
- `ServiceOrderPrint.ts` — HTML A4 + `window.print()`

---

## Correcao — Ocorrencias movidas para o cadastro do cliente (05/06/2026)

- Aba Ocorrencias removida da tela do contrato
- Aba Ocorrencias adicionada no cadastro geral do cliente (entre Financeiro e Documentos)
- Novo endpoint: `GET /api/isp/clients/:clientId/occurrences`
- Novo componente: `ClientOccurrencesTab.tsx`
- Listagem exibe coluna Contrato para identificar a qual contrato pertence
- Formulario de nova ocorrencia mantem select de contrato obrigatorio
- Endpoints de contrato e banco de dados inalterados na logica de negocio

### Arquivos criados

- `apps/backend/src/isp/occurrences/client-occurrences.controller.ts`
- `apps/frontend/src/components/clients/ClientOccurrencesTab.tsx`

### Arquivos modificados

- `apps/backend/src/isp/occurrences/occurrences.service.ts`
- `apps/backend/src/isp/occurrences/occurrences.module.ts`
- `apps/frontend/src/lib/occurrences-api.ts`
- `apps/frontend/src/app/(admin)/clientes/[id]/page.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`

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

---

## Correcao — Checkbox Ocorrencia de Instalacao (05/06/2026)

- Aba Ordens de Servico removida do cadastro do cliente
- Checkbox "Gerar Ocorrencia de instalacao?" adicionado no formulario de cadastro
- Se marcado ao salvar o cliente → cria Ocorrencia automatica tipo Presencial
- Titulo automatico: "Instalacao — {nome do cliente}"
- OS de instalacao continua sendo gerada manualmente pelo operador dentro da Ocorrencia

### Arquivos modificados

- `apps/frontend/src/app/(admin)/clientes/[id]/page.tsx` — removida aba Ordens de Servico
- `apps/frontend/src/app/(admin)/clientes/novo/page.tsx` — checkbox e remocao da secao OS legada
- `apps/backend/src/isp/contracts/dto/create-contract.dto.ts` — campo `generateInstallationOccurrence`
- `apps/backend/src/isp/contracts/contracts.service.ts` — criacao de ocorrencia via `OccurrencesService`
- `apps/backend/src/isp/contracts/contracts.module.ts` — import `OccurrencesModule`
- `apps/backend/src/isp/contracts/contracts.controller.ts` — passa `userId` ao criar contrato
