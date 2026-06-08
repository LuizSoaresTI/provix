# Modulo — Acesso Remoto ao Equipamento do Cliente

**Data:** 07/06/2026

## Objetivo

Permitir acesso remoto ao equipamento do cliente (ONT ou roteador) pelo IP na aba Informacoes Tecnicas do contrato, com NAT temporario no Mikrotik quando o operador nao esta na mesma rede.

---

## Banco de dados

Campos em `contracts` (por schema `provix_isp_{slug}`):

| Coluna | Tipo | Descricao |
|--------|------|-----------|
| `device_type` | ENUM | `ont_huawei`, `router_mikrotik`, `router_tplink`, `router_other` |
| `device_access_port` | SMALLINT | Porta web do equipamento (default 80) |

Script: `apps/backend/scripts/migrate-device-access.js`

---

## Portas por equipamento

| Tipo | Porta |
|------|-------|
| ONT Huawei | 80 (fixa) |
| Roteador Mikrotik | 8291 (editavel) |
| Roteador TP-Link | 8080 (editavel) |
| Outro | 80 (editavel) |

---

## Backend

```
apps/backend/src/isp/network/remote-access/
├── remote-access.service.ts
└── remote-access.controller.ts
```

Registrado em `ContractsModule`.

Metodos Mikrotik em `mikrotik.service.ts`:
- `createRemoteNatRule` — dst-nat + scheduler para remocao automatica
- `removeRemoteNatRule` — remove NAT e scheduler por comment

### Endpoints

```
GET    /api/isp/contracts/:contractId/remote-access
POST   /api/isp/contracts/:contractId/remote-access/nat
DELETE /api/isp/contracts/:contractId/remote-access/nat
```

---

## Frontend

| Arquivo | Funcao |
|---------|--------|
| `ContractDeviceFields.tsx` | Tipo de equipamento + porta na aba Servico |
| `RemoteAccessModal.tsx` | Modal mesma rede / NAT remoto |
| `ContractTechnicalTab.tsx` | IP clicavel na aba Conexao |
| `isp-api.ts` | `getRemoteAccessData`, `createNatAccess`, `removeNatAccess` |

### Fluxo

1. Operador configura equipamento na aba **Servico** do contrato
2. Na aba **Informacoes Tecnicas > Conexao**, clica no IP
3. **Mesma rede** — abre `http://{ip}:{porta}` direto
4. **Acesso remoto** — cria NAT no Mikrotik (porta externa 55000–56000), abre link, contador regressivo, remove ao fechar ou expirar

---

## Deploy

```bash
cd apps/backend && node scripts/migrate-device-access.js
cd /var/www/provix && ./deploy.sh all
```

---

## Arquivos criados

- `apps/backend/scripts/migrate-device-access.js`
- `apps/backend/src/isp/network/remote-access/remote-access.service.ts`
- `apps/backend/src/isp/network/remote-access/remote-access.controller.ts`
- `apps/frontend/src/components/contracts/ContractDeviceFields.tsx`
- `apps/frontend/src/components/contracts/RemoteAccessModal.tsx`

## Arquivos modificados

- `apps/backend/src/isp/nas/mikrotik.service.ts`
- `apps/backend/src/isp/contracts/contracts.module.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/backend/src/isp/contracts/dto/update-contract.dto.ts`
- `apps/frontend/src/lib/isp-api.ts`
- `apps/frontend/src/components/contracts/ContractTechnicalTab.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`
