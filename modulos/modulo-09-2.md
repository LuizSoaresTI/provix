# Modulo 9.2 — Integracao Asaas (PIX + Boleto)

**Status:** Concluido  
**Atualizado em:** 04/06/2026

---

## O que foi implementado

Integracao do gateway **Asaas** sobre a estrutura do Modulo 9.1 (Efi), com PIX, boleto, configuracao por provedor e webhook assincrono.

### Fluxo

```
Admin → Configuracoes → Gateway → bloco Asaas → salva API Key + ambiente

Operador → Fatura → Gerar Cobranca → escolhe gateway (Efi/Asaas) + metodo (PIX/Boleto)

Asaas → POST webhook → baixa automatica da fatura (PAYMENT_RECEIVED / PAYMENT_CONFIRMED)
```

---

## Banco de dados

### Coluna nova em `clients`

- `asaas_customer_id` VARCHAR(50) — ID do cliente no Asaas (`cus_XXXXXXXXX`)

### Migration

- `apps/backend/scripts/migrate-module-9-2.js`
- Itera schemas `provix_isp_{slug}` dos provedores ativos/trial

```bash
cd apps/backend
node scripts/migrate-module-9-2.js
```

---

## Backend

### Arquivos criados

| Arquivo | Descricao |
|---------|-----------|
| `apps/backend/src/isp/gateways/asaas/asaas.service.ts` | Cliente Asaas: criar customer, PIX, boleto, webhook |
| `apps/backend/src/isp/gateways/asaas/asaas-webhook.controller.ts` | Webhook publico POST async |
| `apps/backend/src/isp/gateways/dto/save-asaas-config.dto.ts` | DTO sandbox + api_key |
| `apps/backend/scripts/migrate-module-9-2.js` | Migration asaas_customer_id |

### Arquivos modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/isp/gateways/gateways.module.ts` | Registra AsaasService + AsaasWebhookController |
| `apps/backend/src/isp/gateways/gateways.service.ts` | saveAsaasConfig, getAsaasConfig, rota generateCharge para asaas |
| `apps/backend/src/isp/gateways/gateways.controller.ts` | Endpoints GET/POST asaas/config |
| `apps/backend/src/isp/gateways/dto/generate-charge.dto.ts` | invoice_id como string (UUID) |
| `apps/backend/src/isp/gateways/efi/efi.service.ts` | invoice_id tipado como string |
| `apps/backend/.env.example` | ASAAS_SANDBOX, ASAAS_API_KEY (referencia) |

### Endpoints

| Metodo | Rota | Auth | Descricao |
|--------|------|------|-----------|
| GET | `/api/isp/gateways/asaas/config` | JWT | Busca config (preview da API key) |
| POST | `/api/isp/gateways/asaas/config` | JWT | Salva sandbox + api_key em `client_secret` |
| POST | `/api/isp/gateways/charge` | JWT | Suporta `gateway=asaas` |
| POST | `/api/webhooks/asaas/:slug` | Publico | Webhook Asaas (retorna 200 imediato) |
| GET | `/api/webhooks/asaas/:slug` | Publico | Validacao de URL (retorna `{ ok: true }`) |

### Detalhes Asaas

- API Key armazenada em `gateway_configs.client_secret`
- `client_id` fixo como `'asaas'`
- Cliente Asaas criado uma vez e salvo em `clients.asaas_customer_id`
- PIX: POST `/payments` + GET `/pixQrCode`
- Boleto: POST `/payments` + GET `/identificationField`
- Webhook processa `PAYMENT_RECEIVED` e `PAYMENT_CONFIRMED` de forma assincrona

---

## Frontend

### Arquivos modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/frontend/src/lib/api.ts` | `getAsaasConfig`, `saveAsaasConfig` |
| `apps/frontend/src/app/(admin)/configuracoes/gateway/page.tsx` | Formulario Asaas completo |
| `apps/frontend/src/components/gateways/GatewayConfigModal.tsx` | Modal de configuracao Efi/Asaas |
| `apps/frontend/src/app/(admin)/financeiro/[id]/page.tsx` | Modal com selecao Efi/Asaas |

### Pagina Gateway

- Layout em cards (padrao da tela de usuarios)
- Busca por nome/metodo e filtro por status (configurado/nao configurado)
- Cards Efi e Asaas com badges PIX, Boleto, ambiente e status
- Menu de acoes: Configurar/Editar e Copiar URL webhook
- Formularios abrem em modal (`GatewayConfigModal`)

### Modal Gerar Cobranca

- Carrega configs Efi e Asaas ao abrir
- Desabilita gateway nao configurado
- Seleciona automaticamente se apenas um estiver configurado
- Envia `invoice_id` como UUID string

---

## Variaveis de ambiente (referencia)

```env
ASAAS_SANDBOX=true
ASAAS_API_KEY=
```

Credenciais de producao ficam em `gateway_configs` por provedor — nao no `.env`.

---

## Deploy

```bash
cd apps/backend
node scripts/migrate-module-9-2.js

cd /var/www/provix
./deploy.sh all
```

### Validar webhook

```bash
curl -s -X POST http://localhost:3001/api/webhooks/asaas/bflink \
  -H "Content-Type: application/json" \
  -d '{
    "event": "PAYMENT_RECEIVED",
    "payment": { "id": "pay_teste123", "status": "RECEIVED", "value": 89.90 }
  }'
# Resposta esperada: { "received": true }
```

---

## Configurar webhook no painel Asaas

1. app.asaas.com → Minha Conta → Integracoes → Webhooks
2. URL: `https://seudominio.com/api/webhooks/asaas/{slug}`
3. Eventos: `PAYMENT_RECEIVED`, `PAYMENT_CONFIRMED`

---

## Correcao incluida

- `invoice_id` no endpoint `/charge` corrigido de `number` para `string` (faturas usam UUID)

---

## Proximo modulo

- Modulo 9.3 — Scheduler de cobrancas automaticas
