# Modulo 101 — Integracao Lytex (gateway de pagamento)

**Data:** 28/08/2026
**Status:** codigo em producao (VPS-APP) com migration v064 so em bflink
**Relacionado:** Parte 1 (inspecao OpenAPI + padrao Sicoob)

---

## Parte 3c/4 — URL de webhook no detalhe da conta Lytex

O modal de Portadores (`GatewayAccountModal`) exibe webhooks de efi/asaas/sicoob so no modo editar, no rodape, a partir de `detail.webhook_urls` (backend `buildAccountWebhookUrls`). A Lytex ja estava nesse util desde a Parte 2.5, mas a URL ficava abaixo de multa/juros (facil de nao ver) e nao aparecia no cadastro — a Lytex precisa da URL para colar manualmente no painel (sem registro via API).

Correcao: bloco proprio junto de Client ID/Secret (criar e editar), URL montada com `NEXT_PUBLIC_API_URL` + slug do JWT (`/webhooks/lytex/{slug}`). Sem alterar o bloco de efi/asaas/sicoob.

Arquivo: `apps/frontend/src/components/gateways/GatewayAccountModal.tsx`

---

## Parte 3c-fix — client_secret TEXT (500 ao cadastrar Lytex)

Cadastro da conta Lytex em bflink-producao falhava com HTTP 500: `Data too long for column 'client_secret'` (VARCHAR 255). O Client Secret OAuth da Lytex ultrapassa 255 caracteres.

Migration `v065`: `gateway_configs.client_id` e `client_secret` passam a TEXT (NULL/NOT NULL preservados). Rodar so `--slug=bflink` em producao, igual a v064.

O aviso do Chrome "Password field is not contained in a form" e so console; o bloco Lytex do modal foi envolvido em `<form>` para silenciar. Nao altera efi/asaas/sicoob.

---

## Parte 3c-fix2 — vincular Lytex ao contrato (Tipo de gateway invalido)

Salvar a conta portadora Lytex no contrato (`PATCH` paymentAccountId) falhava: `assertActivePaymentAccountForContract` so aceitava efi/asaas/sicoob/internal, e o ENUM de `contracts.gateway` nao tinha `lytex`.

- `assertActivePaymentAccountForContract` passa a aceitar `lytex` (vinculo no contrato).
- `resolvePaymentAccount` / `generateCharge` continuam SEM lytex (emissao de cobranca = Parte 4).
- Migration `v066`: ENUM de `contracts.gateway` e `invoices.gateway` incluem `lytex`. Producao: so `--slug=bflink`.

---

## Parte 4-parcial — gerar boleto avulso Lytex

`POST /isp/gateways/charge` e o boleto avulso em `/financeiro/:id` falhavam com "Tipo de gateway invalido na conta portadora" porque `resolvePaymentAccount` e o switch de `generateCharge` nao tinham `lytex`.

- `LytexService.generateBoleto` / `generatePix` emitem fatura na API (boleto turbinado = pix+boleto) e gravam barcode/link/pix na fatura Provix.
- `getConfigured` passa a listar Lytex no modal de cobranca.
- Tela `/financeiro/[id]` inclui radio Lytex.

Webhook de baixa automatica ainda nao parseia payload (logger cru da Parte 2).

---

## Parte 2.5/4 — Frontend: cadastro de conta portadora

Inspecao confirmou lista hardcoded no frontend (`GATEWAY_TYPE_LABELS` / `GATEWAY_TYPE_ORDER` em `apps/frontend/src/lib/gateway-accounts.ts`) e whitelist separada no backend (`GATEWAY_ACCOUNT_TYPES` + `validateCreateFields`). Nenhuma das duas incluia `lytex`; o POST `/isp/gateways/accounts` recusaria o tipo mesmo se o select fosse so no React.

### O que foi alterado nesta etapa

- Opcao `lytex` / label "Lytex" no menu Nova conta (Portadores) e no select do modal, no mesmo formato das opcoes existentes.
- Campos do formulario: apenas os genericos `client_id`, `client_secret`, `sandbox` (+ apelido, ativo, multa/juros). Sem certificado e sem campos extras.
- Backend: DTO, create/update/list/mapDetail aceitam `lytex` e persistem `client_id`/`client_secret` reais (nao o placeholder `internal`).
- URL de webhook exibida no detalhe: `POST /api/webhooks/lytex/:slug` (logger da Parte 2; sem `:accountId` porque o controller atual so tem `:slug`).

### O que NAO foi alterado

- Comportamento de efi/asaas/sicoob/internal.
- `GatewaysService.generateCharge` e `gateway-billing.util.ts` (Parte 4).
- ENUM de `contracts.gateway` / `invoices.gateway`.
- Nenhum icone novo: pasta `/icones` nao existe neste checkout; a lista de tipos e so texto (lucide `CreditCard` so no empty state da tela).

### Arquivos modificados (Parte 2.5)

- `apps/frontend/src/lib/gateway-accounts.ts`
- `apps/frontend/src/components/gateways/GatewayAccountModal.tsx`
- `apps/backend/src/isp/gateways/dto/create-gateway-account.dto.ts`
- `apps/backend/src/isp/gateways/gateway-accounts.service.ts`
- `apps/backend/src/isp/gateways/gateway-webhook.util.ts`

Tela: `apps/frontend/src/app/(admin)/configuracoes/portadores/page.tsx` (usa `GATEWAY_TYPE_ORDER`; nao precisou de patch proprio).

---

## Parte 2/4 — service base + migration + webhook logger

## Nome e descricao

Base da integracao Lytex como gateway generico (mesmo padrao Sicoob), fase boleto + Pix (boleto turbinado). Esta etapa NAO liga o gateway no resolver/switch de cobranca e NAO altera ENUM de `contracts.gateway` / `invoices.gateway`.

## O que foi implementado

- Migration `v064`: ENUM `gateway_configs.gateway` passa a incluir `lytex`; tabela `gateway_webhook_logs` para capturar payload cru.
- `LytexService`: token OAuth2 (`obtain_token` + `refresh_token` 30s antes de expirar), criar/consultar/cancelar fatura via `/v2/invoices`.
- `LytexWebhookController`: POST `/api/webhooks/lytex/:slug` grava payload/headers e responde 200 mesmo se a gravacao falhar.
- Endpoint temporario `POST /api/isp/gateways/lytex/test-invoice` (JWT + `@ProviderSlug`) para emitir fatura sandbox de R$ 5,00 com CPF ficticio da doc. Marcado `// TEMPORARIO - remover na Parte 4`.

**Webhook payload ainda nao documentado pela Lytex — capturado via teste real na Parte 3.**

## Arquivos criados

- `apps/backend/scripts/migrations/v064_lytex_gateway.js`
- `apps/backend/src/isp/gateways/lytex/lytex.service.ts`
- `apps/backend/src/isp/gateways/lytex/lytex-webhook.controller.ts`

## Arquivos modificados

- `apps/backend/src/isp/gateways/gateways.module.ts` (registra LytexService + LytexWebhookController)
- `apps/backend/src/isp/gateways/gateways.controller.ts` (endpoint temporario de teste)

## Endpoints

- `POST /api/webhooks/lytex/:slug` — logger cru (sem auth JWT, igual Sicoob/Efi/Asaas)
- `POST /api/isp/gateways/lytex/test-invoice` — JWT; slug pelo decorator (padrao do modulo; nao usa `:slug` no path)

## Observacoes importantes

- Migration v064 rodada SOMENTE em `bflink` nesta etapa. Nao rodar `--all` nem em producao.
- `GatewaysService.generateCharge` / `gateway-billing.util.ts` / ENUM de contratos e faturas NAO foram alterados.
- Valores de item/total no service entram em REAIS e sao convertidos para centavos antes do POST (contrato OpenAPI).
- Header `Authorization: Bearer {accessToken}` segue o securityScheme oauth2 clientCredentials do OpenAPI; a intro nao escreve a palavra Bearer.
- Tabela de log de webhook nao existia em nenhum schema; foi criada nesta migration.
