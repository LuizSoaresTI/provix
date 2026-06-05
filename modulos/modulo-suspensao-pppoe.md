# Módulo — Suspensão PPPoE + Perfil Bloqueio

**Data:** 04/06/2026

---

## Objetivo

- Perfil fixo `suspenso` e pool `bloqueio` criados automaticamente no Mikrotik
- Suspensão de contrato altera **somente** o `profile` do secret PPPoE → `suspenso`
- Reativação restaura o profile do plano (`service_plans.mikrotik_profile` ou slug do nome)
- Plano e `service_plan_id` do contrato **não** são alterados na suspensão/reativação

---

## Backend

### `MikrotikService`
- `ensureBlockingPool` — pool `bloqueio` (10.24.0.2–10.24.3.254)
- `ensureSuspendedProfile` — profile `suspenso` → pool `bloqueio`, rate 512k/512k
- `ensureSuspensionSetup` — pool + profile
- `changePppoeProfile` — altera só `profile` do secret
- `terminateSession` — remove sessão ativa (reativação)
- `suspendPppoeSecret` — profile `suspenso` (sem derrubar sessão)
- `reactivatePppoeSecret` — restaura profile + derruba sessão

### `NasService`
- Criação de NAS Mikrotik: chama `ensureSuspensionSetup` após conexão OK
- `syncPlans`: garante pool/perfil antes de sincronizar planos
- `syncProfiles`: endpoint dedicado

### `ContractsService`
- `suspendContract` — `status = suspended` + profile `suspenso` no Mikrotik
- `reactivateContract` — `status = active` + profile do plano + terminate session
- `updateStatus` — delega suspended/active conforme transição

### Endpoints
- `POST /api/isp/nas/:id/sync-profiles` — cria pool `bloqueio` e profile `suspenso`
- `PATCH /api/isp/contracts/:id/status` — `{ "status": "suspended" | "active" | ... }`

### Banco
- Coluna `service_plans.mikrotik_profile` VARCHAR(100) NULL
- Script: `apps/backend/scripts/migrate-mikrotik-profile.js`

---

## Frontend

- NAS `/rede/nas/:id` — botão **Sincronizar perfis Mikrotik**
- Contrato — botões por status + modal de confirmação ao suspender
- Planos (`ServicePlanForm`) — campo **Profile Mikrotik**

---

## Deploy

```bash
cd /var/www/provix/apps/backend
node scripts/migrate-mikrotik-profile.js
npm run build
cd ../frontend && npm run build
pm2 restart provix-backend provix-frontend && pm2 save
```

### Validar no Mikrotik
- PPP → Profiles → `suspenso`
- IP → Pool → `bloqueio`

```bash
curl -X POST http://localhost:3001/api/isp/nas/{NAS_ID}/sync-profiles \
  -H "Authorization: Bearer $TOKEN"
```

---

## Regras de negócio

| Ação | Sistema | Mikrotik |
|------|---------|----------|
| Suspender | `contracts.status = suspended` | `profile = suspenso` |
| Reativar | `contracts.status = active` | `profile = plano.mikrotik_profile` |
| Ativar (inactive) | `status = active` | `disabled = no` no secret |

O secret **não** é desabilitado na suspensão — o cliente reconecta no perfil de bloqueio.

---

## Badge SUSPENSO + Logs de bloqueio

- **Frontend:** `ContractTechnicalTab` — badge laranja `#F97316` quando `contract_status === 'suspended'`
- **Logs:** `recordSuspensionSession` / `recordReactivationSession` em `PppoeService`
- Motivos: `Suspensão manual`, `Contrato suspenso`, `Reativação manual`
