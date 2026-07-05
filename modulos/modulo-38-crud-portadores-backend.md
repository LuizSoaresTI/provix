# Modulo 38 — CRUD de portadores (backend)

## Descricao

Camada de backend para gerenciar **N contas portadoras** em `gateway_configs` (apos migration v037). Endpoints novos, **aditivos** — os endpoints existentes de configuracao unica (`save*Config`, `get*Config`) permanecem inalterados.

Escopo desta tarefa: **gestao das contas apenas**. Cobranca, webhooks e uso de `payment_account_id` em contratos/faturas ficam para tarefas futuras.

## O que foi implementado

### Novo servico `GatewayAccountsService`

Logica de CRUD multi-conta isolada em `gateway-accounts.service.ts`, sem alterar fluxos de cobranca existentes.

### Endpoints novos (`GatewaysController`)

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/isp/gateways/accounts` | Lista contas (`?type=efi\|asaas\|sicoob\|internal` opcional) |
| GET | `/isp/gateways/accounts/:id` | Detalhe para edicao (segredos mascarados/omitidos) |
| POST | `/isp/gateways/accounts` | Cria conta; primeira do tipo recebe `is_default=true` |
| PUT | `/isp/gateways/accounts/:id` | Atualiza; secret/senha vazio mantem valor atual |
| POST | `/isp/gateways/accounts/:id/set-default` | Padrao do tipo em transacao; rejeita conta inativa |
| POST | `/isp/gateways/accounts/:id/toggle-active` | Alterna `active`; aviso se padrao com vinculos |

Todos usam `@ProviderSlug()` do JWT. Autenticacao: apenas `JwtAuthGuard` (mesmo padrao dos endpoints atuais de gateway — sem `@Roles`).

### Endpoint existente atualizado

**GET `/isp/gateways/configured`** — resposta passa a ser objeto:

```json
{
  "gateways": [ /* formato anterior intacto */ ],
  "accounts_by_type": {
    "efi": [{ "id": 2, "apelido": "...", "is_default": true }]
  }
}
```

O metodo interno `GatewaysService.getConfigured()` continua retornando **array** (compatibilidade com `contracts.service.ts` e demais consumidores internos). A composicao `{ gateways, accounts_by_type }` ocorre no controller.

Metodo auxiliar adicionado: `GatewaysService.getAccountsByType()`.

## Padrao de seguranca (segredos)

Replicado dos endpoints existentes:

| Tipo | Listagem | Detalhe |
|------|----------|---------|
| efi | Sem `client_secret` | `client_id` sim; `client_secret` omitido |
| asaas | Sem secret | `api_key_preview` (8 chars + `...`) |
| sicoob | Sem senha cert | `cert_configured` boolean; sem `sicoob_cert_password` |
| internal | Sem placeholders secret | `pix_key` visivel (mesmo padrao internal config) |

## Validacao por tipo (POST)

- **efi:** `client_id`, `client_secret`, `apelido`
- **asaas:** `api_key`, `apelido`
- **sicoob:** campos `sicoob_*`, `pix_key`, certificado `.pfx` + senha na criacao
- **internal:** `pix_key`, `apelido`

## Arquivos

| Acao | Arquivo |
|------|---------|
| Criado | `apps/backend/src/isp/gateways/gateway-accounts.service.ts` |
| Criado | `apps/backend/src/isp/gateways/dto/create-gateway-account.dto.ts` |
| Criado | `apps/backend/src/isp/gateways/dto/update-gateway-account.dto.ts` |
| Modificado | `apps/backend/src/isp/gateways/gateways.controller.ts` |
| Modificado | `apps/backend/src/isp/gateways/gateways.service.ts` (`getAccountsByType`) |
| Modificado | `apps/backend/src/isp/gateways/gateways.module.ts` |
| Criado | `modulos/modulo-38-crud-portadores-backend.md` |

## Nao alterado (conforme escopo)

- `saveEfiConfig`, `saveAsaasConfig`, `saveSicoobConfig`, `saveInternalConfig`
- `client-billing.service.ts`, `carne.service.ts`, `contracts.service.ts`, webhooks
- Frontend
- Deploy producao (`./deploy.sh` nao executado)

## Testes Passo 4 — bflink (via API)

Base: conta existente `gateway_configs` id=1 (efi, `is_default=1`).

### 1. POST create segunda conta efi

```json
{
  "id": 2,
  "gateway": "efi",
  "apelido": "Efi Conta Teste 2",
  "sandbox": true,
  "active": true,
  "is_default": false,
  "client_id": "teste_id_2",
  "cert_configured": false
}
```

(Sem `client_secret` na resposta.)

### 2. POST set-default id=2

Conta 2: `is_default: true`. Conta 1 apos GET: `is_default: false`.

### 3. POST toggle-active id=1

Conta 1: `active: false` (nao apagada).

### 4. GET /isp/gateways/accounts?type=efi

Duas contas listadas; nenhuma expoe `client_secret`.

### 5. GET /isp/gateways/configured

```json
{
  "gateways": [{ "value": "efi", "label": "Gerencianet Efi", "sandbox": 1 }],
  "accounts_by_type": {
    "efi": [{ "id": 2, "apelido": "Efi Conta Teste 2", "is_default": true }]
  }
}
```

## Observacoes

- Colunas `fine_percent` / `daily_interest_percent` em `gateway_configs` detectadas dinamicamente (bflink v001 nao possui; superget producao possui).
- Upload opcional de certificado via campo `cert` (multipart) em POST/PUT, mesmo padrao dos endpoints Efi/Sicoob existentes.
