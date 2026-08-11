# Relatório: Estado Atual da Integração Sicoob no Provix

## Data da varredura
16/06/2026

## Arquivos encontrados

> **Nota:** O projeto usa monorepo em `/var/www/provix/apps/` (não `/var/www/provix/backend/`). Os comandos foram executados nos caminhos corretos.

### Backend

| Arquivo | Função |
|---------|--------|
| `/var/www/provix/apps/backend/src/isp/gateways/sicoob/sicoob.service.ts` | Serviço principal — OAuth2, PIX, boleto, webhooks, cancelamento |
| `/var/www/provix/apps/backend/src/isp/gateways/sicoob/sicoob-webhook.controller.ts` | Controller de webhooks PIX e boleto |
| `/var/www/provix/apps/backend/src/isp/gateways/dto/save-sicoob-config.dto.ts` | DTO de configuração Sicoob |
| `/var/www/provix/apps/backend/src/isp/gateways/gateways.service.ts` | Persistência de config, roteamento de cobranças |
| `/var/www/provix/apps/backend/src/isp/gateways/gateways.controller.ts` | Endpoints REST autenticados |
| `/var/www/provix/apps/backend/src/isp/gateways/gateways.module.ts` | Registro do módulo |
| `/var/www/provix/apps/backend/src/isp/gateways/dto/generate-charge.dto.ts` | DTO genérico de cobrança (inclui `sicoob`) |
| `/var/www/provix/apps/backend/src/isp/clients/client-billing.service.ts` | Geração PIX/boleto por fatura + cancelamento gateway |
| `/var/www/provix/apps/backend/src/isp/clients/client-billing.controller.ts` | Endpoints de cobrança do cliente |
| `/var/www/provix/apps/backend/src/isp/financial/carne.service.ts` | Carnê — chama `sicoobService.generateBoleto()` |
| `/var/www/provix/apps/backend/src/isp/contracts/dto/create-contract.dto.ts` | Campo `gateway` aceita `sicoob` |
| `/var/www/provix/apps/backend/src/isp/contracts/dto/update-contract.dto.ts` | Campo `gateway` aceita `sicoob` |
| `/var/www/provix/apps/backend/src/common/paths.ts` | `getCertsDir(slug)` → `/var/www/provix/certs/{slug}/` |
| `/var/www/provix/apps/backend/src/common/utils/crypto.util.ts` | Criptografia da senha do certificado |

### Frontend

| Arquivo | Função |
|---------|--------|
| `/var/www/provix/apps/frontend/src/app/(admin)/configuracoes/gateway/page.tsx` | Listagem e status dos gateways |
| `/var/www/provix/apps/frontend/src/components/gateways/GatewayConfigModal.tsx` | Formulário de configuração Sicoob |
| `/var/www/provix/apps/frontend/src/components/clients/ClientBillingTab.tsx` | Geração de boleto/PIX na aba financeiro do cliente |
| `/var/www/provix/apps/frontend/src/components/clients/BoletoPdfModal.tsx` | Visualização do PDF do boleto |
| `/var/www/provix/apps/frontend/src/components/contracts/ContractGatewayFields.tsx` | Seleção de portador no contrato |
| `/var/www/provix/apps/frontend/src/app/(admin)/financeiro/[id]/page.tsx` | Página de fatura individual |
| `/var/www/provix/apps/frontend/src/lib/api.ts` | Funções `getSicoobConfig`, `saveSicoobConfig`, webhooks |

---

## Análise do Serviço Backend Principal

### Arquivo: `apps/backend/src/isp/gateways/sicoob/sicoob.service.ts`

#### URLs da API Sicoob

| Ambiente | Auth | PIX | Boleto (Cobrança Bancária V3) |
|----------|------|-----|-------------------------------|
| **Produção** | `https://auth.sicoob.com.br/auth/realms/cooperado/protocol/openid-connect/token` | `https://api.sicoob.com.br/pix/api/v2` | `https://api.sicoob.com.br/cobranca-bancaria/v3` |
| **Sandbox** | `https://sandbox.sicoob.com.br/sicoob/sandbox/openapi/oauth/token` | `https://sandbox.sicoob.com.br/sicoob/sandbox/pix/api/v2` | `https://sandbox.sicoob.com.br/sicoob/sandbox/cobranca-bancaria/v3` |

#### Criação de boleto

- **Endpoint Sicoob:** `POST https://api.sicoob.com.br/cobranca-bancaria/v3/boletos`
- **Método HTTP:** `POST`
- **Método Provix:** `generateBoleto(slug, invoiceId)` → chama `buildBoletoBody()` e envia via `makeRequest()`

#### Payload enviado (completo — montado por `buildBoletoBody()`)

```json
{
  "numeroCliente": "<sicoob_conta_cedente — número do convênio/cedente>",
  "codigoModalidade": 1,
  "numeroContaCorrente": "<sicoob_numero_conta ou 0>",
  "codigoEspecieDocumento": "DM",
  "dataEmissao": "<data atual YYYY-MM-DD>",
  "dataVencimento": "<due_date da fatura ou +7 dias>",
  "valor": "<total ou amount — usa amount se houver desconto antecipado>",
  "seuNumero": "<invoice.id truncado em 15 chars>",
  "identificacaoEmissaoBoleto": 1,
  "identificacaoDistribuicaoBoleto": 1,
  "numeroParcela": 1,
  "aceite": true,
  "gerarPdf": true,
  "codigoCadastrarPIX": 1,
  "pagador": {
    "numeroCpfCnpj": "<CPF/CNPJ sem máscara>",
    "nome": "<client_name até 100 chars>",
    "endereco": "<rua, número>",
    "bairro": "<bairro ou 'Centro'>",
    "cidade": "<cidade ou 'Nova Cruz'>",
    "cep": "<8 dígitos ou '59215000'>",
    "uf": "<UF 2 letras ou 'RN'>",
    "email": "<opcional — client_email>"
  },
  "mensagensInstrucao": [
    "Multa X% apos vencimento",
    "Juros X% ao dia",
    "Atraso 7 dias: suspensao servico"
  ],
  "tipoMulta": 2,
  "dataMulta": "<vencimento + 1 dia>",
  "valorMulta": "<fine_percent — padrão 2>",
  "tipoJurosMora": 1,
  "dataJurosMora": "<vencimento + 1 dia>",
  "valorJurosMora": "<daily_interest_percent — padrão 0.033>",
  "tipoDesconto": 0,
  "numeroContratoCobranca": "<opcional — sicoob_numero_contrato_cobranca>"
}
```

> Campos condicionais: `tipoMulta`, `tipoJurosMora`, `tipoDesconto` e subcampos variam conforme configuração. `numeroContratoCobranca` só é incluído se configurado.

#### Campo de modelo de emissão

| Campo | Valor atual | Significado atual |
|-------|-------------|-------------------|
| `identificacaoEmissaoBoleto` | **1** | Banco/cooperativa emite |
| `identificacaoDistribuicaoBoleto` | **1** | Banco/cooperativa distribui (Correios quando contratado) |

**Localização no código:** `buildBoletoBody()`, linhas 401-402.

Não há campo configurável no banco ou frontend — valores **hardcoded** no serviço.

#### Autenticação

**Produção:**
1. `getAccessToken()` — OAuth2 `client_credentials` com mTLS
2. Body: `grant_type=client_credentials`, `client_id`, `scope` (boletos, pix, webhooks)
3. Token cacheado em memória por slug (`Map`), renovado 30s antes do `expires_in`
4. Cada request envia headers: `Authorization: Bearer {token}` e `client_id: {client_id}`

**Sandbox:**
- Boleto usa bearer estático: `1301865f-c6bc-38f3-9f49-666dbcfc59c3` (sem mTLS)
- `POST /boletos` no sandbox retorna 400 — usa `GET /boletos/segunda-via` como workaround

#### Certificado mTLS

| Item | Valor |
|------|-------|
| **Upload** | `POST /isp/gateways/sicoob/config` — campo multipart `cert` (.pfx) |
| **Diretório no servidor** | `/var/www/provix/certs/{slug}/sicoob_cert_{timestamp}.pfx` |
| **Coluna no banco** | `gateway_configs.sicoob_cert_path` |
| **Senha** | `gateway_configs.sicoob_cert_password` (criptografada AES via `crypto.util`) |
| **Uso** | `https.Agent({ pfx, passphrase })` em `httpsRequest()` |

#### Tratamento de resposta (boleto)

Após `POST /boletos`, extrai de `resultado`:
- `nossoNumero` → `gateway_charge_id`
- `linhaDigitavel` / `codigoBarras` → `boleto_barcode`
- `pdfBoleto` → `boleto_pdf` (prefixo `data:application/pdf;base64,`)
- `qrCode` / `codigoQrCode` → `pix_qrcode` (boleto híbrido)

Atualiza `invoices` com `gateway='sicoob'`, `payment_method='boleto'`.

#### Tratamento de erro

- `httpsRequest()` rejeita status >= 400 com `BadRequestException`
- `formatSicoobError()` parseia `mensagens[]`, `moreInformation`, `httpMessage`
- Dica especial se mensagem contém "CONTRATO DE COBRANCA"
- Erros de conexão: `Erro de conexao com Sicoob: {message}`
- Certificado ausente/inválido: exceções em `getCertPassword()` e `httpsRequest()`
- Webhooks: try/catch por item — não interrompe processamento dos demais

#### Outros métodos relevantes

| Método | Endpoint Sicoob | Uso |
|--------|-----------------|-----|
| `generatePix()` | `POST /cob` + `GET /loc/{id}/qrcode` | PIX avulso |
| `baixarBoleto()` | `POST /boletos/{nossoNumero}/baixar` | Cancelamento de boleto |
| `cancelarCobranca()` | `PATCH /cob/{txid}` | Cancelamento PIX |
| `cancelarTituloGateway()` | Orquestra baixa boleto ou cancel PIX | Cancelamento de título no Provix |
| `registrarWebhook()` | `PUT /webhook/{pixKey}` | Registro webhook PIX |
| `registrarWebhookBoleto()` | `POST /webhooks` (cobrança) | Registro webhook boleto |
| `processPixWebhook()` | — | Baixa automática via webhook PIX |
| `processBoletoPagamento()` | — | Baixa automática via webhook boleto |

---

## Análise do Webhook Sicoob

### Arquivo: `apps/backend/src/isp/gateways/sicoob/sicoob-webhook.controller.ts`

Controller: `@Controller('webhooks/sicoob')` — **sem autenticação JWT** (público para o Sicoob).

| Método | Rota Provix (via Apache `/api`) | Função |
|--------|--------------------------------|--------|
| `GET` | `/api/webhooks/sicoob/pix/:slug` | Validação do webhook PIX |
| `POST` | `/api/webhooks/sicoob/pix/:slug` | Recebe notificação PIX |
| `GET` | `/api/webhooks/sicoob/pix/:slug/pix` | Alias de validação |
| `POST` | `/api/webhooks/sicoob/pix/:slug/pix` | Alias de recebimento PIX |
| `GET` | `/api/webhooks/sicoob/boleto/:slug` | Validação webhook boleto |
| `POST` | `/api/webhooks/sicoob/boleto/:slug` | Recebe notificação boleto |

#### Fluxo webhook PIX (`processPixWebhook`)

1. Itera `payload.pix[]`
2. Busca fatura por `gateway_charge_id = txid` e `gateway = 'sicoob'`
3. Fallback: busca boleto híbrido por `pix_qrcode LIKE %txid%` ou valor
4. Marca fatura como `paid` (`status`, `paid_at`, `gateway_paid_at`)
5. Registra log em `activity_logs` via `ActivityLogsService`

#### Fluxo webhook boleto (`processBoletoPagamento`)

1. Extrai notificações de `payload` (array, `boletos`, `dados`, `notificacoes`)
2. Para cada item, extrai `nossoNumero` (vários aliases)
3. Busca fatura por `gateway_charge_id` (com variantes de padding zeros)
4. Fallback por `seuNumero` (= invoice.id)
5. Marca como paga e registra log de atividade

#### Registro de webhooks (via painel)

- **PIX:** `PUT https://api.sicoob.com.br/pix/api/v2/webhook/{pixKey}` com `{ webhookUrl }`
- **Boleto:** `POST https://api.sicoob.com.br/cobranca-bancaria/v3/webhooks` com:
  ```json
  {
    "url": "https://app.provixisp.com.br/api/webhooks/sicoob/boleto/{slug}",
    "codigoTipoMovimento": 7,
    "codigoPeriodoMovimento": 1
  }
  ```

---

## Análise do Frontend

### Arquivo: `apps/frontend/src/components/gateways/GatewayConfigModal.tsx`

**Como o usuário configura o Sicoob:**

| Campo no formulário | Enviado ao backend | Obrigatório |
|---------------------|-------------------|-------------|
| Sandbox (checkbox) | `sandbox` | Sim |
| Client ID | `client_id` | Sim |
| Cooperativa | `numero_cooperativa` | Sim |
| Conta corrente | `numero_conta` | Sim |
| Conta cedente | `sicoob_conta_cedente` | Sim |
| Contrato cobrança | `sicoob_numero_contrato_cobranca` | Opcional |
| Chave PIX | `pix_key` | Sim |
| Senha do certificado | `cert_password` | Na 1ª config ou troca |
| Certificado .pfx | `cert` (multipart) | Na 1ª config |
| Dias tolerância bloqueio | `block_days_after_due` | Sim (padrão 3) |

**Não existe** campo para modelo de emissão/distribuição no frontend.

**Payload enviado:** `FormData` via `POST /isp/gateways/sicoob/config`

Botões adicionais (após config salva):
- Registrar Webhook PIX → `POST /isp/gateways/sicoob/register-webhook`
- Registrar Webhook Boleto → `POST /isp/gateways/sicoob/register-webhook-boleto`

### Arquivo: `apps/frontend/src/app/(admin)/configuracoes/gateway/page.tsx`

- Lista gateways com status configurado/não configurado
- Para Sicoob exibe: Sandbox/Produção, cooperativa e conta
- Abre `GatewayConfigModal` ao clicar em configurar

### Arquivo: `apps/frontend/src/components/clients/ClientBillingTab.tsx`

- Detecta gateway do contrato (`contracts.gateway`) com prioridade sobre flags
- Botão "Gerar Boleto Sicoob" chama API de cobrança com `gateway: 'sicoob'`
- Não envia parâmetros de emissão — delegado ao backend

### Arquivo: `apps/frontend/src/lib/api.ts`

```typescript
getSicoobConfig()           → GET  /isp/gateways/sicoob/config
saveSicoobConfig(FormData)  → POST /isp/gateways/sicoob/config
registerSicoobWebhook()     → POST /isp/gateways/sicoob/register-webhook
registerSicoobWebhookBoleto() → POST /isp/gateways/sicoob/register-webhook-boleto
```

---

## Configurações Salvas no Banco

Tabela: `provix_isp_{slug}.gateway_configs` onde `gateway = 'sicoob'`

| Coluna | Origem | Uso na integração |
|--------|--------|-------------------|
| `gateway` | Fixo `'sicoob'` | Identificador |
| `sandbox` | Formulário | Ambiente sandbox/produção |
| `client_id` | Formulário | OAuth2 + header `client_id` |
| `client_secret` | Fixo `'sicoob'` | Placeholder (não usado na API) |
| `sicoob_cert_path` | Upload certificado | Caminho do .pfx no servidor |
| `sicoob_cert_password` | Formulário (criptografada) | Senha do certificado mTLS |
| `sicoob_numero_cooperativa` | Formulário | Referência (não enviada no payload boleto) |
| `sicoob_numero_conta` | Formulário | `numeroContaCorrente` no boleto |
| `sicoob_conta_cedente` | Formulário | `numeroCliente` no boleto |
| `sicoob_numero_contrato_cobranca` | Formulário | `numeroContratoCobranca` (opcional) |
| `sicoob_pix_key` | Formulário (`pix_key`) | Chave PIX + registro webhook |
| `auto_boleto` | Herdado de billing options | Geração automática de boletos |
| `auto_boleto_months` | Herdado de billing options | Meses de carnê automático |
| `block_days_after_due` | Formulário | Dias para bloqueio após vencimento |
| `fine_percent` | Backend (padrão 2.0) | Multa no payload (`valorMulta`) |
| `daily_interest_percent` | Backend (padrão 0.033) | Juros no payload (`valorJurosMora`) |
| `active` | Sistema | Gateway ativo |
| `created_at` / `updated_at` | Sistema | Timestamps |

**Campos na fatura (`invoices`) usados pela integração:**

| Coluna | Preenchida por |
|--------|----------------|
| `gateway` | `'sicoob'` |
| `gateway_charge_id` | `nossoNumero` (boleto) ou `txid` (PIX) |
| `payment_method` | `'boleto'` ou `'pix'` |
| `boleto_barcode` | Linha digitável ou código de barras |
| `boleto_pdf` | PDF base64 do boleto |
| `pix_qrcode` | QR Code do boleto híbrido ou PIX avulso |
| `pix_qrcode_image` | Imagem QR (só PIX avulso) |
| `gateway_paid_at` | Webhook de pagamento |

**Contrato (`contracts.gateway`):** enum `efi | asaas | internal | sicoob` — define portador padrão.

---

## Fluxo de geração de boleto (ponta a ponta)

```
Frontend (ClientBillingTab / carnê / financeiro)
  → POST /api/isp/clients/billing/boleto  { invoice_id, gateway: 'sicoob' }
    → client-billing.service.generateBoleto()
      → sicoob.service.generateBoleto()
        → buildBoletoBody()  ← identificacaoEmissaoBoleto: 1, identificacaoDistribuicaoBoleto: 1
        → POST https://api.sicoob.com.br/cobranca-bancaria/v3/boletos
        → UPDATE invoices (pdf, barcode, qrcode, gateway_charge_id)
```

Alternativa via `POST /api/isp/gateways/charge` com `{ invoice_id, payment_method: 'boleto', gateway: 'sicoob' }`.

---

## Conclusão: O que precisa ser alterado para modelo sedente

Com base na varredura e no relatório de documentação (`relatorio_emissao_boleto_sedente.md`):

### 1. Arquivo(s) que precisam ser alterados

| Prioridade | Arquivo | Alteração |
|------------|---------|-----------|
| **Obrigatório** | `apps/backend/src/isp/gateways/sicoob/sicoob.service.ts` | `buildBoletoBody()` — trocar valores 1→2 |
| Opcional | Mesmo arquivo | Extrair constantes ou config se quiser tornar configurável |
| Não necessário | Frontend | Sem campo de emissão hoje |
| Não necessário | `gateway_configs` | Sem coluna para modelo de emissão |
| Não necessário | Webhooks | Fluxo de baixa independe do modelo |
| Não necessário | `carne.service.ts` | Usa `generateBoleto()` — herda a correção |

### 2. Campo(s) específicos no payload

```typescript
// ATUAL (banco emite + banco distribui / correios)
identificacaoEmissaoBoleto: 1,
identificacaoDistribuicaoBoleto: 1,

// DESEJADO (cedente/sedente emite e distribui digitalmente)
identificacaoEmissaoBoleto: 2,
identificacaoDistribuicaoBoleto: 2,
```

### 3. Configuração salva que precisa ser atualizada?

**Não.** Não existe coluna no banco nem campo no frontend para modelo de emissão. A mudança é exclusivamente no código do `buildBoletoBody()`.

Se no futuro quiser flexibilidade por provedor, seria necessário:
- Nova coluna em `gateway_configs` (ex.: `sicoob_modelo_emissao`)
- Campo no `GatewayConfigModal`
- Migration versionada

### 4. Riscos e pontos de atenção

| Risco | Detalhe |
|-------|---------|
| Contrato cooperativa | Confirmar com Sicoob se a conta está habilitada para emissão/distribuição pelo cedente (valor 2) |
| Boletos já emitidos | Alteração só afeta **novos** boletos — títulos anteriores mantêm modelo original |
| Sandbox | `POST /boletos` não funciona no sandbox — teste real só em produção ou homologação Sicoob |
| `gerarPdf: true` | Já compatível com modelo sedente — Provix gera e armazena PDF |
| Entrega ao cliente | Provix entrega via `BoletoPdfModal` / aba financeiro — não depende dos Correios |
| Tarifa de registro | Tarifa de registro eletrônico do boleto permanece — apenas postagem Correios é eliminada |
| Carnê automático | `carne.service.ts` chama o mesmo `generateBoleto()` — corrigido automaticamente |
| `fine_percent` / `daily_interest_percent` | Colunas podem estar pendentes em alguns provedores (ver `modulo-migrations-versionadas.md`) — serviço usa fallback 2% e 0.033% |

---

## Observações adicionais

1. **Monorepo:** código em `/var/www/provix/apps/backend/` e `/var/www/provix/apps/frontend/`, não em `/var/www/provix/backend/`.

2. **Certificados:** armazenados em `/var/www/provix/certs/{slug}/` — um arquivo por upload, sem rotação automática de arquivos antigos.

3. **Boleto híbrido:** `codigoCadastrarPIX: 1` gera QR Code PIX junto com o boleto — webhook PIX também pode baixar boleto híbrido via fallback.

4. **Cancelamento:** `cancelarTituloGateway()` chama `baixarBoleto()` para boletos e `cancelarCobranca()` para PIX avulso — integrado ao cancelamento de título no `client-billing.service.ts`.

5. **Documentação interna:** módulos relevantes em `modulos/modulo-sicoob-backend.md`, `modulos/modulo-sicoob-webhook.md`, `modulos/modulo-sicoob-frontend.md` e correções `correcao-sicoob-*`.

6. **Relatório complementar:** `relatorios/relatorio_emissao_boleto_sedente.md` documenta os valores da API Sicoob e impacto financeiro da mudança.
