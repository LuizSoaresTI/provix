# Módulo 9.1 — Integração Gerencianet Efí

**Status:** ✅ Concluído  
**Data de execução:** 01/06/2026

---

## O que foi implementado

### Banco de dados
- Tabela `gateway_configs` criada em cada schema de provedor (via script migrate-module-9-1.js)
- Colunas adicionadas em `invoices`: gateway, gateway_charge_id, payment_method, pix_qrcode, pix_qrcode_image, boleto_barcode, boleto_link, boleto_pdf, gateway_paid_at

### Backend
- `GatewaysModule` com `GatewaysController` e `GatewaysService`
- `EfiService` — integração com SDK `sdk-typescript-apis-efi`:
  - Geração de cobrança PIX (pixCreateImmediateCharge + pixGenerateQRCode)
  - Geração de boleto Bolix (createOneStepCharge)
  - Processamento de webhook PIX
  - Processamento de notificação Boleto
- `EfiWebhookController` — endpoints públicos para callbacks da Efí
- Upload de certificado .p12 via Multer (armazenado em /var/www/provix/certs/{slug}/)
- Script de migration: apps/backend/scripts/migrate-module-9-1.js

### Endpoints criados
- GET  /api/isp/gateways/efi/config
- POST /api/isp/gateways/efi/config (multipart com cert .p12)
- POST /api/isp/gateways/charge
- GET  /api/webhooks/efi/pix/:slug (validação Efí)
- POST /api/webhooks/efi/pix/:slug (webhook PIX)
- POST /api/webhooks/efi/boleto/:slug (webhook Boleto)

### Frontend
- /configuracoes/gateway — formulário de configuração Efí com upload de .p12
- /financeiro/:id — seção de cobrança com modal e exibição de QR Code/Boleto
- Menu Configurações atualizado com "Gateway de Pagamento"

---

## Observações

- Credenciais reais precisam ser configuradas no painel Efí
- Certificado .p12 obrigatório para PIX — gerado no painel Efí
- Webhook URLs devem ser configuradas no painel Efí após ter domínio/SSL
- Próximo módulo: **Módulo 9.2 — Integração Asaas**
