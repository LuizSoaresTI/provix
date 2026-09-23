# Correcao — Webhooks Efí / notification_url apos cutover DNS (app-k3s)

data=2026-09-22
motivo=Fatura #3337 paga na Efí nao baixou no Provix — webhook nao aplicado apos DNS apontar para app-k3s.

## Achados

1. `notification_url` das cobrancas ja estava correta:
   `https://app.provixisp.com.br/api/webhooks/efi/boleto/superget/4`
2. Endpoint publico responde 200 (GET/POST) com certificado Let's Encrypt.
3. `API_BASE_URL` nao estava no Secret do backend (usava o default do codigo — dominio correto, mas agora ficou explicito).
4. Webhooks Efí boleto nao eram gravados em `gateway_webhook_logs` (diagnostico cego).
5. Nao havia conciliacao periodica Efí (so Lytex).

## Correcoes

- Secret `provix-backend-env`: `API_BASE_URL=https://app.provixisp.com.br/api`
- Log de webhooks Efí (PIX/boleto) em `gateway_webhook_logs`
- Cron `EfiReconciliationService` a cada 15 min (mesmo padrao Lytex) — consulta `detailCharge` e baixa se `paid`
- Imagem `provix-backend:efi-webhook-fix-99eb7ec`

## Validacao

- POST teste em `/api/webhooks/efi/boleto/superget/4` → `{"ok":true}` e linha em `gateway_webhook_logs`
- Fatura #3337 ja reconciliada manualmente antes (paga)

servidores_de_producao_contatados=nenhum (so app-k3s + API Efí publica)
