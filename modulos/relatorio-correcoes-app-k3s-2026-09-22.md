# Relatorio — Correcoes app-k3s / producao (22/09/2026)

data=2026-09-22
periodo_aproximado=06:14–07:25 (America/Sao_Paulo)
ambiente=app-k3s (DNS de app.provixisp.com.br ja apontando para 2.25.197.150)
executado_via=srv-dev → k3s-dev → app-k3s
servidores_de_producao_contatados=VPS-APP e VPS-BANCO apenas leitura pontual (e-mail LE / fingerprint JWT / hashes); sem alteracao de config nesses hosts
autorizado_por=Luiz (prompts e pedidos nesta sessao)

---

## Contexto

Apos o cutover de DNS de `app.provixisp.com.br` para o app-k3s, o site passou a servir com certificado auto-assinado do Traefik e o frontend ainda chamava a API pelo IP publico. Em seguida apareceram falhas de login e boleto pago na Efí sem baixa no Provix.

Este relatorio consolida **todas as correcoes** feitas nesta manha.

---

## 1. Certificado Let's Encrypt (PROMPT AA)

**Problema:** navegador com `ERR_CERT_AUTHORITY_INVALID` / "Sua conexao nao e particular" — Traefik usava certificado auto-assinado.

**Correcao:**
- DNS confirmado alinhado: A=`2.25.197.150`, AAAA=`2a02:4780:75:9a5c::1` (mesmo host app-k3s)
- HelmChartConfig Traefik: resolver ACME `letsencrypt` (HTTP-01, entrypoint `web`), e-mail `luiz@nocti.com.br`
- PVC `kube-system/traefik` 128Mi para persistir `/data/acme.json`
- Ingress `provix` com `certresolver: letsencrypt` e host `app.provixisp.com.br`
- Redirect HTTP→HTTPS no entrypoint `web` + `allowACMEByPass`
- Service `traefik` forçado de volta para `ClusterIP` (Helm tinha revertido para LoadBalancer)

**Resultado:**
- Issuer: `C=US, O=Let's Encrypt, CN=YR2`
- Site HTTPS no dominio sem aviso de autoridade
- Acesso por IP continua com cert auto-assinado (esperado)

**Arquivos / docs:** `modulo-159-certificado-letsencrypt.md`, manifests em `/root/provix/infra/app-k3s/` (k3s-dev)

---

## 2. Frontend chamando API pelo IP (ERR_CERT no login)

**Problema:** pagina abria no dominio (LE ok), mas o JS fazia POST para `https://2.25.197.150/api/...` → `ERR_CERT_AUTHORITY_INVALID` e "Credenciais invalidas".

**Causa:** imagem `provix-frontend:test-99eb7ec` (PROMPT S) com `NEXT_PUBLIC_API_URL=https://2.25.197.150/api` embutido no build Next.js.

**Correcao:**
- Secret `provix-frontend-env` → `NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api`
- Rebuild + deploy `provix-frontend:domain-le2-99eb7ec` (novos hashes de chunks para invalidar cache do browser)

**Resultado:** login chama `https://app.provixisp.com.br/api/...` (mesmo dominio / mesmo cert LE).

**Doc:** `correcao-frontend-api-url-dominio-app-k3s.md`

---

## 3. Login provedor 401 apos URL corrigida

**Problema:** `POST /api/auth/provider/login` → 401 "Credenciais invalidas".

**Diagnostico:**
- API/JWT ok; hashes de senha na replica = producao
- Havia `login_ok` e depois `login_failed` para o mesmo usuario (senha errada na tentativa ou e-mail em multiplos ISPs)
- Bug: `loginProvider` tinha `catch {}` vazio — erro apos senha valida virava 401 generico

**Correcao:**
- `apps/backend/src/auth/auth.service.ts`: remover catch silencioso no caminho de senha valida; logar falha de query; normalizar `password_hash` Buffer→string
- Imagem `provix-backend:login-fix-99eb7ec`

**Observacao operacional:** mesmo e-mail pode existir em mais de um provedor (ex.: hi-digital e superget) com senhas diferentes; usar a senha do ISP correto e a aba **Provedor**.

**Doc:** `correcao-login-provider-401-app-k3s.md`

---

## 4. Boleto / fatura #3337 pago no banco sem baixa no Provix

**Cliente:** TIAGO DE MORAIS (`clientes/2`, SuperGet)  
**Fatura:** `#3337` — boleto Efí, charge `1063948962`, R$ 5,00

| Onde | Antes da correcao |
|------|-------------------|
| Efí | `paid` — pagamento em 22/09/2026 (~07:10) |
| Provix | `overdue`, `paid_at` nulo |
| Webhooks locais | tabela `gateway_webhook_logs` vazia (Efí boleto nao logava) |

**Correcao pontual:** reconciliacao manual — fatura marcada `paid` no Provix + activity log.

**Causa de fundo:** webhook nao aplicado no momento do pagamento (cutover/certificado/sem fallback de conciliacao Efí). A `notification_url` da cobranca ja estava correta:
`https://app.provixisp.com.br/api/webhooks/efi/boleto/superget/4`

---

## 5. Webhooks Efí + conciliacao automatica (evitar novo #3337)

**Problema:** sem garantia de baixa automatica se o webhook falhasse de novo.

**Correcoes:**
1. Secret backend: `API_BASE_URL=https://app.provixisp.com.br/api` (explicito)
2. Log de webhooks Efí (PIX/boleto) em `gateway_webhook_logs`
3. Novo cron `EfiReconciliationService` a cada **15 minutos** (padrao Lytex): `detailCharge` → se `paid`, baixa local
4. Webhook boleto responde 200 mesmo em erro de processamento (Evita Efí desativar a URL; cron cobre)
5. Imagem `provix-backend:efi-webhook-fix-99eb7ec`

**Arquivos alterados (codigo):**
- `apps/backend/src/isp/scheduler/efi-reconciliation.service.ts` (novo)
- `apps/backend/src/isp/scheduler/scheduler.module.ts`
- `apps/backend/src/isp/gateways/efi/efi-webhook.controller.ts`
- `apps/backend/src/isp/gateways/efi/efi.service.ts` (`logRawWebhook` / `markWebhookProcessed`)

**Validacao:** POST teste no webhook → `{"ok":true}` + linha em `gateway_webhook_logs`; `API_BASE_URL` presente no pod.

**Doc:** `correcao-efi-webhook-reconciliacao-app-k3s.md`

---

## Estado final (checklist)

| Item | Status |
|------|--------|
| HTTPS dominio com Let's Encrypt | ok |
| Frontend API no dominio (nao IP) | ok |
| Login provedor (sem catch silencioso) | ok |
| Fatura #3337 baixada | ok (reconciliacao manual) |
| Webhook Efí alcancavel + log | ok |
| Conciliacao Efí periodica (15 min) | ok |
| NodePorts 80/443/30080/30443 / Traefik ClusterIP | mantidos |

---

## Imagens / tags em uso no app-k3s (apos as correcoes)

| Workload | Tag |
|----------|-----|
| frontend | `provix-frontend:domain-le2-99eb7ec` |
| backend | `provix-backend:efi-webhook-fix-99eb7ec` |

---

## Docs relacionados (detalhe)

- `modulo-159-certificado-letsencrypt.md`
- `correcao-frontend-api-url-dominio-app-k3s.md`
- `correcao-login-provider-401-app-k3s.md`
- `correcao-efi-webhook-reconciliacao-app-k3s.md`

---

## Proximos cuidados (nao feitos nesta sessao)

- Monitorar proximos pagamentos Efí reais (webhook log + baixa em segundos; senao cron em ate ~15 min)
- Confirmar no painel Efí se ha notificacoes com falha no periodo do certificado auto-assinado
- Opcional: reconciliar em lote outras faturas `pending/overdue` que ja estejam `paid` na Efí (o cron passa a cobrir)

segredo_impresso=nao
deploy_aplicacao=sim (frontend + backend no app-k3s)
tipo_loadbalancer=nao
