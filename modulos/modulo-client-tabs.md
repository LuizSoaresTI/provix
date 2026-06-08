# Modulo — Abas Documentos, Anotacoes e Historico do Cliente

**Data:** 04/06/2026

---

## O que foi implementado

Tres novas abas no cadastro do cliente (`/clientes/[id]`):

1. **Documentos** — upload de arquivos (PDF, JPG, PNG, WEBP) vinculados opcionalmente a um contrato
2. **Anotacoes** — notas de texto vinculadas obrigatoriamente a um contrato
3. **Historico** — log de atividades do cliente e contratos, com busca e paginacao

Integracao de `activity_logs` nos servicos de contratos, faturas, ocorrencias, OS e gateway Efí.

---

## Banco de dados

Tabelas criadas em cada schema `provix_isp_{slug}`:

| Tabela | Descricao |
|--------|-----------|
| `client_documents` | Arquivos do cliente/contrato |
| `client_notes` | Anotacoes por contrato |
| `activity_logs` | Historico de acoes |

**Observacao:** IDs de cliente, contrato e usuario usam `CHAR(36)` (UUID), conforme schema existente do Provix — nao `INT UNSIGNED` do rascunho inicial.

**Migration:**

```bash
cd apps/backend
node scripts/migrate-client-tabs.js
```

---

## Arquivos criados

### Backend

- `apps/backend/scripts/migrate-client-tabs.js`
- `apps/backend/src/isp/clients/documents/documents.controller.ts`
- `apps/backend/src/isp/clients/documents/documents.service.ts`
- `apps/backend/src/isp/clients/notes/notes.controller.ts`
- `apps/backend/src/isp/clients/notes/notes.service.ts`
- `apps/backend/src/isp/clients/activity-logs/activity-logs.controller.ts`
- `apps/backend/src/isp/clients/activity-logs/activity-logs.service.ts`

### Frontend

- `apps/frontend/src/lib/client-tabs-api.ts`
- `apps/frontend/src/components/clients/ClientDocumentsTab.tsx`
- `apps/frontend/src/components/clients/ClientNotesTab.tsx`
- `apps/frontend/src/components/clients/ClientHistoryTab.tsx`

---

## Arquivos modificados

### Backend

- `apps/backend/src/isp/clients/clients.module.ts`
- `apps/backend/src/isp/contracts/contracts.module.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/backend/src/isp/contracts/contracts.controller.ts`
- `apps/backend/src/isp/invoices/invoices.module.ts`
- `apps/backend/src/isp/invoices/invoices.service.ts`
- `apps/backend/src/isp/invoices/invoices.controller.ts`
- `apps/backend/src/isp/occurrences/occurrences.module.ts`
- `apps/backend/src/isp/occurrences/occurrences.service.ts`
- `apps/backend/src/isp/occurrences/occurrences.controller.ts`
- `apps/backend/src/isp/occurrences/occurrence-service-orders.service.ts`
- `apps/backend/src/isp/occurrences/occurrence-service-orders.controller.ts`
- `apps/backend/src/isp/service-orders/service-orders.module.ts`
- `apps/backend/src/isp/service-orders/service-orders.service.ts`
- `apps/backend/src/isp/service-orders/service-orders.controller.ts`
- `apps/backend/src/isp/gateways/gateways.module.ts`
- `apps/backend/src/isp/gateways/efi/efi.service.ts`

### Frontend

- `apps/frontend/src/app/(admin)/clientes/[id]/page.tsx`

---

## Endpoints

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/isp/clients/:clientId/documents` | Lista documentos |
| POST | `/api/isp/clients/:clientId/documents` | Upload (multipart) |
| DELETE | `/api/isp/clients/:clientId/documents/:id` | Remove documento |
| GET | `/api/isp/clients/:clientId/notes` | Lista anotacoes |
| POST | `/api/isp/clients/:clientId/notes` | Cria anotacao |
| DELETE | `/api/isp/clients/:clientId/notes/:id` | Remove anotacao |
| GET | `/api/isp/clients/:clientId/logs?limit=&offset=` | Historico |

---

## Uploads

Arquivos salvos em `/var/www/provix/uploads/{slug}/documentos/` via `getUploadsDir()`.

URL publica: `/uploads/{slug}/documentos/{arquivo}` — servido pelo Nest (`ServeStaticModule`) e Apache (Alias `/uploads`).

Limite: 10MB por arquivo. Tipos: PDF, JPEG, PNG, WEBP.

---

## Activity logs integrados

| Servico | Evento |
|---------|--------|
| DocumentsService | Upload de documento |
| ContractsService | Suspensao, reativacao, alteracao login PPPoE |
| InvoicesService | Geracao e baixa manual de fatura |
| EfiService | Baixa automatica via gateway |
| OccurrencesService | Nova ocorrencia |
| OccurrenceServiceOrdersService | Nova OS de ocorrencia |
| ServiceOrdersService | Nova OS geral |

---

## Deploy

```bash
cd /var/www/provix
# apos enviar arquivos via scp
mkdir -p /var/www/provix/uploads
cd apps/backend && node scripts/migrate-client-tabs.js
cd /var/www/provix && ./deploy.sh all
```

Validar Apache: Alias `/uploads` apontando para `/var/www/provix/uploads`.

---

## Correcoes posteriores

### Historico — usuario e IP na geracao de fatura (05/06/2026)

Detalhes em [`correcao-historico-usuario-ip-jun-2026.md`](./correcao-historico-usuario-ip-jun-2026.md).

- Fatura gerada manualmente passa a registrar usuario logado e IP
- Baixa manual na aba Financeiro do cliente passa a registrar IP
- Registros antigos nao sao alterados retroativamente

---

## Pendencias / observacoes

- Configuracao Apache (`Alias /uploads`) deve ser feita manualmente no servidor se ainda nao existir
- Links clicaveis no Objeto Relacionado (Fatura, OS, Ocorrencia) podem ser refinados em iteracao futura
