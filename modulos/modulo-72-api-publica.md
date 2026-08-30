# Modulo 72 — API Publica do Provix

**Status:** CONCLUIDO E EM PRODUCAO  
**Go-live formal:** 05/07/2026 (deploy VPS-APP + smoke test + v035 released)

---

## Fundacao — API Keys e Guard

Esta primeira etapa cria a fundacao da API Publica do Provix (API Keys, guard e tela de gerenciamento).

## Banco de dados

Foi criada a migration `v035_isp_api_keys.js`, responsavel por criar a tabela central `provix_core.isp_api_keys`.

Estrutura da tabela:

```sql
CREATE TABLE IF NOT EXISTS `isp_api_keys` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `provider_id` CHAR(36) NOT NULL,
  `provider_slug` VARCHAR(100) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `token_hash` VARCHAR(255) NOT NULL,
  `token_preview` VARCHAR(16) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_used_at` DATETIME NULL,
  `created_by` VARCHAR(100) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `revoked_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_token_hash` (`token_hash`),
  INDEX `idx_provider_slug` (`provider_slug`),
  INDEX `idx_is_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

As chaves ficam em `provix_core` porque o guard precisa identificar o provedor antes de saber qual schema ISP usar.

## Seguranca do token

- O token completo e gerado com `crypto.randomBytes(32).toString('hex')`.
- O banco armazena apenas `token_hash` com SHA-256.
- O token em claro e retornado somente no momento da criacao.
- Listagens nunca retornam `token_hash`.
- A UI exibe `token_preview`, formado pelos 8 primeiros caracteres, reticencias e os 4 ultimos caracteres do token original.
- Revogacao e soft delete: `is_active = 0` e `revoked_at = NOW()`. Nao ha `DELETE`.

## Guard da API Publica

O `ApiKeyGuard` autentica requisicoes pelo header:

```http
Authorization: Bearer <token>
```

Fluxo:

1. Valida a existencia e o formato do header.
2. Chama `ApiKeysService.validateToken(token)`.
3. Busca a key ativa em `provix_core.isp_api_keys` usando `SHA2(?, 256)` no MySQL.
4. Atualiza `last_used_at`.
5. Injeta `req.apiKeyContext = { providerSlug, providerId, keyId }`.

Tambem foi criado o decorator `@ApiProviderSlug()` para endpoints publicos futuros extrairem o slug do contexto da API Key.

## Backend

Arquivos criados:

- `apps/backend/scripts/migrations/v035_isp_api_keys.js`
- `apps/backend/src/public-api/api-keys/api-keys.service.ts`
- `apps/backend/src/public-api/api-keys/api-key.guard.ts`
- `apps/backend/src/public-api/api-keys/api-provider-slug.decorator.ts`
- `apps/backend/src/public-api/api-keys/api-keys.module.ts`
- `apps/backend/src/public-api/public-api.module.ts`
- `apps/backend/src/isp/api-keys/isp-api-keys.controller.ts`
- `apps/backend/src/isp/api-keys/isp-api-keys.module.ts`

Arquivos modificados:

- `apps/backend/src/app.module.ts`

Endpoints criados para gerenciamento no painel ISP:

- `POST /isp/api-keys` — gera nova chave
- `GET /isp/api-keys` — lista chaves do provedor logado
- `DELETE /isp/api-keys/:id` — revoga chave

Esses endpoints usam `JwtAuthGuard`, `RolesGuard` e `@Roles('admin')`. O `providerSlug` vem do JWT via `@ProviderSlug()`.

## Frontend

Arquivos criados:

- `apps/frontend/src/app/(admin)/configuracoes/api-keys/page.tsx`

Arquivos modificados:

- `apps/frontend/src/lib/api.ts`
- `apps/frontend/src/components/layout/ProviderSidebar.tsx`

A tela `Configuracoes > Chaves de API` permite:

- listar chaves;
- gerar uma nova chave por nome;
- copiar o token completo apenas apos a criacao;
- revogar chaves com confirmacao.

## Observacoes importantes

- Esta etapa nao cria endpoints publicos de clientes, contratos, faturas ou chamados.
- A fundacao esta pronta para os proximos controllers REST em `/api/v1/`.
- O token completo nao pode ser recuperado depois da criacao.

---

## Endpoints — Clientes e Contratos

Segunda etapa da API Publica: endpoints REST em `/api/v1/` autenticados por `ApiKeyGuard`.

### Autenticacao

Todas as rotas abaixo exigem:

```http
Authorization: Bearer <token>
```

O `providerSlug` e obtido exclusivamente do contexto da API Key (`@ApiProviderSlug()`), nunca de body, query ou headers manuais.

### Clientes — `/api/v1/clients`

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/v1/clients` | Lista paginada (search, status, person_type, page, limit max 100) |
| GET | `/api/v1/clients/:id` | Detalhe do cliente (campos internos omitidos) |
| POST | `/api/v1/clients` | Cria cliente (`created_by = api:{keyId}`) |
| PATCH | `/api/v1/clients/:id` | Atualiza cliente |

Campos omitidos nas respostas: `asaas_customer_id`, `created_by`, `ie_indicador`, `nfcom_automatica`.

Busca (`search`) inclui nome, email, CPF/CNPJ e login PPPoE (JOIN com `contracts`).

### Contratos — `/api/v1/contracts` e aninhado

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/v1/clients/:clientId/contracts` | Contratos do cliente |
| GET | `/api/v1/contracts/:id` | Detalhe do contrato (+ notes) |
| POST | `/api/v1/contracts/:id/suspend` | Suspende contrato ativo |
| POST | `/api/v1/contracts/:id/reactivate` | Reativa contrato suspenso |

Campos omitidos: `pppoe_password`, `portal_password_hash`, `mikrotik_sync_error`.

### Status de conexao (`is_online`) — 30/08/2026

`GET /api/v1/contracts/:id` e `GET /api/v1/clients/:clientId/contracts` passam a incluir:

```json
"is_online": true
```

Tipo: `boolean | null`.

- Reaproveita `ContractsService.attachOnlineFlags` (a mesma logica do painel interno).
- RADIUS (`nas.type = radius_nas`): `provix_radius.radacct` com sessao aberta, `provider_slug` e janela anti-fantasma de 3h.
- Mikrotik (`nas.type = mikrotik_api`): `pppoe_sessions` com `disconnected_at IS NULL`.
- `true` = sessao ativa no banco; `false` = sem sessao (ou NAS/login ausente); `null` = falha ao consultar o status (o restante do contrato continua na resposta, sem HTTP 500).
- Nao chama Mikrotik/RADIUS ao vivo. Nao expoe `last_seen_at` / `session_started_at` porque `attachOnlineFlags` nao fornece esses campos.
- `nas_type` e usado so internamente no JOIN e **nao** entra na allow-list publica.

Suspend/reactivate retornam `{ message, status, mikrotikWarning? }` e registram log com `userName: API Key: {nome}`.

### Arquivos criados (etapa Clientes e Contratos)

- `apps/backend/src/public-api/clients/public-clients.controller.ts`
- `apps/backend/src/public-api/clients/public-clients.mapper.ts`
- `apps/backend/src/public-api/clients/dto/public-create-client.dto.ts`
- `apps/backend/src/public-api/clients/dto/public-update-client.dto.ts`
- `apps/backend/src/public-api/contracts/public-contracts.controller.ts`
- `apps/backend/src/public-api/common/public-api.mapper.ts`
- `apps/backend/src/public-api/common/api-key-context.decorator.ts`

### Arquivos modificados (etapa Clientes e Contratos)

- `apps/backend/src/public-api/public-api.module.ts`
- `apps/backend/src/public-api/api-keys/api-keys.service.ts` (keyName no contexto)
- `apps/backend/src/isp/clients/clients.service.ts` (`findAllPublic`)
- `apps/backend/src/isp/contracts/contracts.service.ts` (`findByClientPublic`, `findOnePublic`)
- `apps/backend/src/isp/common/contract-nas-name.sql.ts` (compatibilidade schema legado sem `pppoe_sessions`)

### Observacao sobre schema legado (bflink srv-dev)

O provedor de teste `bflink` no srv-dev ainda usa schema antigo (UUID, colunas ausentes como `person_type`, `status_changed_at`). Neste ambiente:

- GET de clientes e contratos funciona normalmente.
- POST/PATCH de clientes e suspend/reactivate podem falhar ate aplicacao das migrations pendentes no schema.
- Em provedores com schema atualizado (ex.: superget em producao), todos os endpoints devem operar conforme especificado.

---

## Endpoints — Faturas e Chamados

Terceira etapa da API Publica: faturas (com PIX estatico) e ocorrencias/chamados.

### Faturas — `/api/v1/invoices` e aninhado

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/v1/clients/:clientId/invoices` | Faturas do cliente (status, page, limit max 100) |
| GET | `/api/v1/invoices/:id` | Detalhe da fatura (inclui `pix_qrcode`, omite base64) |
| POST | `/api/v1/invoices/:id/pay` | Baixa manual (`userName: API Key`) |
| GET | `/api/v1/invoices/:id/pix` | Gera ou recupera PIX estatico (BR Code + QR) |

Campos omitidos na listagem: `pix_qrcode`, `pix_qrcode_image`, `gateway_charge_id`.

No detalhe: `pix_qrcode_image` e `gateway_charge_id` omitidos; `pix_qrcode` incluido.

Endpoint `/pix` retorna `{ qrcode, qrcode_image, tx_id, merchant_name, valor, manual_settlement }`.
Se Gateway Interno nao configurado: HTTP 424 Failed Dependency.

### Chamados (ocorrencias) — `/api/v1/occurrences`

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/v1/occurrences` | Lista (contract_id, client_id, status, page, limit max 100) |
| GET | `/api/v1/occurrences/:id` | Detalhe da ocorrencia |
| POST | `/api/v1/occurrences` | Abre chamado (`userId: api`) |

Resposta POST 201: `{ id, number, message: 'Ocorrencia cadastrada com sucesso' }`.

Se a tabela `occurrences` nao existir no schema (ex.: bflink legado no dev): HTTP 503 Service Unavailable com mensagem explicativa — nao e bug do codigo.

### Arquivos criados (etapa Faturas e Chamados)

- `apps/backend/src/public-api/invoices/public-invoices.controller.ts`
- `apps/backend/src/public-api/invoices/dto/public-pay-invoice.dto.ts`
- `apps/backend/src/public-api/occurrences/public-occurrences.controller.ts`
- `apps/backend/src/public-api/occurrences/dto/public-create-occurrence.dto.ts`
- `apps/backend/src/public-api/common/mysql-errors.util.ts`

### Arquivos modificados (etapa Faturas e Chamados)

- `apps/backend/src/public-api/public-api.module.ts`
- `apps/backend/src/public-api/common/public-api.mapper.ts`
- `apps/backend/src/isp/invoices/invoices.service.ts` (`findAllPublicByClient`, `findOnePublic`)
- `apps/backend/src/isp/occurrences/occurrences.service.ts` (`findAllPublic`, `findOnePublic`)

### Observacao dev — bflink

- Schema legado pode nao ter tabela `occurrences` (usa `support_tickets` antigo) — chamados retornam 503 no dev.
- Faturas dependem de dados existentes; Gateway Interno requer `internal_billing_config` para gerar PIX.

Correcao: `activityLogsService.log()` em payInvoice/suspendContract/reactivateContract envolvido em try/catch para evitar que falha de auditoria derrube operacao principal.

---

## Correcao critica 1/2 — bloqueio real de criacao de chaves (05/07/2026)

### Problema

Remover o item "Chaves de API" do `ProviderSidebar` nao impede `POST /api/isp/api-keys` via curl/Postman com JWT admin.

### Solucao

Variavel de ambiente `PUBLIC_API_MODULE_ENABLED` (default `false`):

- `POST /api/isp/api-keys` — bloqueado com **403 Forbidden** enquanto nao for `true`
- `GET /api/isp/api-keys` e `DELETE /api/isp/api-keys/:id` — **nao** bloqueados (listagem/revogacao de chaves existentes)

### Arquivos

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/isp/api-keys/isp-api-keys.controller.ts` | Checagem `ConfigService` no metodo `generate()` |
| `apps/backend/.env` (srv-dev) | `PUBLIC_API_MODULE_ENABLED=false` |
| `apps/backend/.env` (VPS-APP) | `PUBLIC_API_MODULE_ENABLED=false` |
| `apps/backend/.env.example` | Documentacao da variavel |

### Teste srv-dev

```
POST /api/isp/api-keys (PUBLIC_API_MODULE_ENABLED=false)
→ HTTP 403 — Modulo de API Publica ainda em finalizacao...
```

Pos-go-live (`PUBLIC_API_MODULE_ENABLED=true`): POST retorna HTTP 201.

---

## Correcao critica 2/2 — allow-list explicita nos GET de recurso unico (05/07/2026)

### Problema

`GET /api/v1/clients/:id` usava `findOne()` com `SELECT *` e removia apenas 4 campos via blacklist (`sanitizeClientDetail`). Colunas novas na tabela vazariam automaticamente.

### Solucao

Fonte da verdade passa a ser `SELECT` explicito (allow-list). Blacklist (`sanitizeClientDetail`) mantida como camada extra.

### Campos expostos por endpoint (revisao 2026-07-05)

#### `GET /api/v1/clients` (lista)

`id`, `name`, `cpf_cnpj`, `person_type` (se coluna existir), `email`, `phone`, `whatsapp`, `status`, `address_city`, `address_state`, `address_zip`, `created_at`

#### `GET|POST|PATCH /api/v1/clients/:id` (detalhe)

`id`, `name`, `cpf_cnpj`, `person_type?`, `email`, `phone`, `whatsapp`, `birth_date`, `status`, `address_street`, `address_number`, `address_complement`, `address_neighborhood`, `address_city`, `address_state`, `address_zone?`, `address_zip`, `notes`, `created_at`

**Omitidos (nunca na query):** `asaas_customer_id`, `created_by`, `ie_indicador`, `nfcom_automatica`, `address_ibge_code`, `address_lat`, `address_lng`, `updated_at`

#### `GET /api/v1/clients/:clientId/contracts` (lista)

`id`, `type`, `status`, `start_date`, `end_date`, `price`, `due_day`, `pppoe_username`, `ip_address`, `service_plan_id`, `pop_id`, `mikrotik_synced`, `created_at` (sem `notes` na listagem)

#### `GET /api/v1/contracts/:id` (detalhe)

Mesmos campos acima + `notes`

**Omitidos:** `pppoe_password`, `portal_password_hash`, `mikrotik_sync_error`, demais colunas tecnicas

#### `GET /api/v1/clients/:clientId/invoices` (lista)

`id`, `contract_id`, `client_id`, `reference_month`, `amount`, `discount`, `fine`, `interest`, `total`, `status`, `due_date`, `paid_at`, `payment_method`, `gateway`, `created_at` (sem `pix_qrcode` na listagem — mapper)

#### `GET /api/v1/invoices/:id` (detalhe)

Campos da lista + `pix_qrcode`

**Omitidos:** `pix_qrcode_image`, `gateway_charge_id`, `boleto_*`, `paid_by`, `notes`, etc.

#### `GET /api/v1/occurrences` e `GET /api/v1/occurrences/:id`

`id`, `number`, `contract_id`, `type`, `title`, `description`, `status`, `opened_by`, `opened_at`, `closed_at`, `resolution`

### Arquivos alterados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/isp/clients/clients.service.ts` | `findOnePublic`, `clientPublicListColumns`, `clientPublicDetailColumns` |
| `apps/backend/src/public-api/clients/public-clients.controller.ts` | Usa `findOnePublic` em GET/POST/PATCH |
| `apps/backend/src/isp/contracts/contracts.service.ts` | Comentario auditoria em `contractPublicSelect` |
| `apps/backend/src/isp/invoices/invoices.service.ts` | Comentario auditoria em `invoicePublicSelect` |
| `apps/backend/src/isp/occurrences/occurrences.service.ts` | Comentario auditoria allow-list |

### Testes srv-dev (chave temporaria revogada apos testes)

- `GET /clients/1` — 19 campos allow-list; **sem** `asaas_customer_id`, `created_by`, `updated_at`
- `GET /clients?limit=1` — 12 campos lista
- `GET /contracts/1` — **sem** `pppoe_password`
- `GET /invoices/1` — **sem** `gateway_charge_id`; com `pix_qrcode`
- Isolamento: `GET /clients/9` com chave bflink → **404**
- Controle: `GET /clients/1` com chave bflink → **200**

**Commit:** `acf7688`

---

## Deploy conjunto e go-live formal (05/07/2026)

### Historico resumido

| Etapa | Data | Observacao |
|-------|------|------------|
| Fundacao API Keys + guard | srv-dev | v035, tela `/configuracoes/api-keys` |
| Endpoints `/api/v1/` clientes, contratos, faturas, ocorrencias | srv-dev | commit `b129702` marcado INCOMPLETO |
| Deploy incidental via modulo 73 | 05/07/2026 | `git pull` VPS-APP trouxe `b129702` sem go-live previsto |
| v035 aplicada em VPS-BANCO | follow-up | tabela `isp_api_keys` criada (status testing) |
| Contencao menu | commit `2449e20` | remove item sidebar |
| Correcao critica 1/2 | commit `f5296d0` | `PUBLIC_API_MODULE_ENABLED=false` bloqueia POST |
| Correcao critica 2/2 | commit `acf7688` | allow-list explicita em clientes |
| Smoke test pre-lancamento | 05/07/2026 | chave temporaria via INSERT direto no banco |
| Go-live | commit `de293a6` | menu restaurado, env `true`, v035 released |

### Commits de producao (sequencia)

```
f5296d0  modulo 72: bloqueia criacao de API keys enquanto PUBLIC_API_MODULE_ENABLED=false
2449e20  modulo 72: restaura contencao do menu Chaves de API...
acf7688  modulo 72: allow-list explicita de campos em GET /clients/:id...
de293a6  modulo 72: go-live formal — reabre menu Chaves de API e habilita criacao de chaves
```

### Smoke test pre-lancamento (Parte C — producao)

Chave temporaria: INSERT direto em `isp_api_keys` (`smoke-test-pre-launch-mod72`, id=3) — necessario porque `PUBLIC_API_MODULE_ENABLED=false` bloqueava POST.

| Teste | Resultado |
|-------|-----------|
| `GET /v1/clients/1` allow-list (19 campos, sem campos internos) | OK |
| `GET /v1/clients/9` isolamento (chave bflink) | HTTP 404 |
| `POST /isp/api-keys` JWT admin | HTTP 403 (bloqueio ativo) |
| `GET /isp/api-keys` JWT admin | HTTP 200 |
| `GET /v1/clients`, `/contracts/1`, `/invoices/1` | HTTP 200 |

### Go-live (Parte D — producao)

| Acao | Evidencia |
|------|-----------|
| v035 → `released` | `released_at: 2026-07-05 21:43:10`, `released_by: admin@provix.com.br` |
| `PUBLIC_API_MODULE_ENABLED=true` | srv-dev + VPS-APP `.env` |
| Menu "Chaves de API" | linha 68 `ProviderSidebar.tsx` + deploy frontend |
| `./deploy.sh all` VPS-APP | exit 0, Sistema online |
| `POST /isp/api-keys` pos-go-live | HTTP **201** (`go-live-test-mod72-revogar`, id=4, revogada) |

Todas as chaves de teste revogadas (`is_active=0`): ids 1–4 em `isp_api_keys`.

### Configuracao producao atual

```
PUBLIC_API_MODULE_ENABLED=true   # apps/backend/.env VPS-APP e srv-dev
```

### Pendencias DESEJAVEIS (tarefa futura)

1. **Rate limiting** — `@Throttle()` nos endpoints `/api/v1/*`
2. **Auditoria uniforme** — incluir `keyId`/`keyName` em pay invoice, create client e occurrences (hoje parcial)
3. **timingSafeEqual** — comparacao constant-time no guard (defesa em profundidade)
4. **Limpeza** — linhas revogadas de teste em `isp_api_keys` (soft delete permanece; opcional arquivar)
