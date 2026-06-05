# Aba Técnica — Sessão PPPoE e Logs de Conexão

**Status:** ✅ Concluído  
**Data de execução:** 04/06/2026

---

## O que foi implementado

### Banco de dados
- Tabela `pppoe_sessions` em cada schema `provix_isp_{slug}`
- Script: `apps/backend/scripts/migrate-pppoe-sessions.js` (usa `.env`, provedores `status IN ('active','trial')`)
- IDs `contract_id` e `nas_id` como **CHAR(36)** (UUID do projeto)

### Backend
- `apps/backend/src/isp/pppoe/pppoe.service.ts` — sessão via `MikrotikService`, histórico e sync de logs
- `apps/backend/src/isp/pppoe/pppoe.controller.ts` — 3 endpoints REST
- `PppoeModule` registrado em `app.module.ts`
- NAS resolvido por: `contracts.nas_id` → NAS do POP → primeiro NAS Mikrotik ativo

### Frontend
- `ContractTechnicalTab.tsx` — 3 sub-abas na aba **Técnico** do contrato
- **Conexão** — tempo real, botão Atualizar, auto-refresh 60s
- **Logs** — histórico, Sincronizar, Carregar mais
- **FTTx / ONU** — placeholder

### Endpoints

| Método | Rota |
|--------|------|
| GET | `/api/isp/contracts/:contractId/pppoe/session` |
| GET | `/api/isp/contracts/:contractId/pppoe/history?limit=50` |
| POST | `/api/isp/contracts/:contractId/pppoe/sync-logs` |

---

## Deploy

```bash
cd /var/www/html/provix
tar -czf provix-pppoe-tech-tab.tar.gz \
  apps/backend/src/isp/pppoe \
  apps/backend/src/isp/nas/mikrotik.service.ts \
  apps/backend/src/app.module.ts \
  apps/backend/src/database/schema.service.ts \
  apps/backend/scripts/migrate-pppoe-sessions.js \
  apps/frontend/src/components/contracts/ContractTechnicalTab.tsx \
  apps/frontend/src/app/\(admin\)/clientes/\[id\]/contratos/\[contractId\]/page.tsx \
  apps/frontend/src/lib/isp-api.ts \
  modulos/modulo-pppoe-tech.md

# No servidor:
cd /var/www/provix && tar -xzf provix-pppoe-tech-tab.tar.gz
cd apps/backend && node scripts/migrate-pppoe-sessions.js && npm run build
cd ../frontend && npm run build
pm2 restart provix-backend provix-frontend && pm2 save
```

---

## Testes manuais

1. Contrato com NAS Mikrotik e login PPPoE → aba Técnico → Conexão
2. `GET .../pppoe/session` com JWT do provedor
3. Sincronizar logs → `POST .../pppoe/sync-logs`
4. Histórico → `GET .../pppoe/history`

---

*Provix · Módulo PPPoE Tech Tab*
