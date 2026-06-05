# Modulo 9.4 — Cobranca Interna (PIX Proprio)

**Status:** Concluido  
**Atualizado em:** 04/06/2026

---

## O que foi implementado

### Cobranca Interna sem gateway

- Provedor cadastra chave PIX, nome do favorecido e cidade (padrao EMV BACEN)
- Sistema gera payload PIX estatico com valor e QR Code em base64
- Baixa sempre manual (admin/financeiro) — sem webhook
- Tercerio bloco na pagina `/configuracoes/gateway`

---

## Banco de dados

### Migration `migrate-module-9-4.js`

Coluna `gateway` em `invoices` — ENUM atualizado para incluir `internal`.

Tabela `internal_billing_config` em cada schema `provix_isp_{slug}`:

| Coluna | Tipo |
|--------|------|
| `pix_key` | VARCHAR(255) |
| `pix_key_type` | ENUM cpf, cnpj, email, phone, evp |
| `merchant_name` | VARCHAR(25) |
| `merchant_city` | VARCHAR(15) |
| `active` | TINYINT(1) |

```bash
cd apps/backend
node scripts/migrate-module-9-4.js
```

---

## Backend — arquivos

### Criados

| Arquivo |
|---------|
| `apps/backend/scripts/migrate-module-9-4.js` |
| `apps/backend/src/isp/gateways/internal/pix-emv.util.ts` |
| `apps/backend/src/isp/gateways/internal/internal-billing.service.ts` |
| `apps/backend/src/isp/gateways/dto/save-internal-config.dto.ts` |
| `apps/backend/src/isp/gateways/dto/generate-internal-pix.dto.ts` |

### Modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/package.json` | `qrcode`, `@types/qrcode` |
| `apps/backend/src/isp/gateways/gateways.controller.ts` | endpoints internal |
| `apps/backend/src/isp/gateways/gateways.service.ts` | gateway `internal` em charge |
| `apps/backend/src/isp/gateways/gateways.module.ts` | `InternalBillingService` |
| `apps/backend/src/isp/gateways/dto/generate-charge.dto.ts` | gateway `internal` |
| `apps/backend/src/isp/clients/client-billing.service.ts` | PIX via internal |
| `apps/backend/src/isp/clients/client-billing.controller.ts` | gateway `internal` |

---

## Endpoints

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/isp/gateways/internal/config` | Busca config |
| POST | `/api/isp/gateways/internal/config` | Salva config |
| POST | `/api/isp/gateways/internal/pix` | Gera QR PIX para fatura |
| POST | `/api/isp/gateways/charge` | `gateway: internal` + `payment_method: pix` |

Cliente: `POST /api/isp/clients/:clientId/billing/pix` com `gateway: internal`

---

## Frontend — arquivos

| Arquivo | Alteracao |
|---------|-----------|
| `apps/frontend/src/lib/api.ts` | `getInternalConfig`, `saveInternalConfig` |
| `apps/frontend/src/components/gateways/GatewayConfigModal.tsx` | formulario Cobranca Interna |
| `apps/frontend/src/app/(admin)/configuracoes/gateway/page.tsx` | terceiro card |
| `apps/frontend/src/components/clients/ClientBillingTab.tsx` | gateway internal + aviso baixa manual |
| `apps/frontend/src/app/(admin)/financeiro/[id]/page.tsx` | opcao Cobranca Interna |

---

## Deploy

```bash
cd apps/backend
npm install qrcode @types/qrcode --legacy-peer-deps
node scripts/migrate-module-9-4.js

cd /var/www/provix
./deploy.sh all
```

---

## Correcao payload PIX invalido (04/06/2026)

- Adicionado campo EMV `01` = `12` (cobranca com valor — obrigatorio pelo padrao BACEN)
- Chaves com 11 digitos e DDD+9 detectadas como **telefone**, nao CPF
- Telefone no payload: formato `+55DDDnumero` (ex: `+5584981047981`)
- Campo **Tipo da chave** no modal de configuracao (Gateway)

---

## Observacoes

- Nome do favorecido: max 25 caracteres (EMV)
- Cidade: max 15 caracteres (EMV)
- `txId` no payload = UUID da fatura (25 chars, sem hifen)
- Faturas gravam `gateway = internal`, `pix_qrcode` e `pix_qrcode_image`
- Sem confirmacao automatica de pagamento
