# Modulo 9.5 — Boleto PIX Hibrido

**Status:** Implementado

---

## O que foi implementado

Documento de cobranca interno (sem gateway externo) com QR Code PIX e instrucoes para pagamento presencial. Ideal para provedores com publico diverso.

### Funcionalidades

- Geracao via endpoint dedicado com dados da empresa (Modulo 10.1)
- QR Code PIX via payload EMV (Cobranca Interna 9.4)
- Desconto ate o vencimento configuravel no plano de servico
- Multa e juros configuraveis no gateway (padrao: 2% + 0,033% ao dia)
- Modal com visualizacao, botao Imprimir (react-to-print) e Fechar
- Botao "Gerar Boleto PIX" na aba Financeiro do cliente
- Baixa sempre manual — sem webhook

### Estrutura do documento

- Cabecalho: logo, nome do provedor, CNPJ, telefone
- Dados do cliente, plano, descricao e valor
- Desconto ate vencimento (quando configurado no plano)
- Multa e juros apos vencimento
- Secao PIX com QR Code e copia e cola
- Endereco presencial e mensagem de rodape configuravel

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/backend/src/isp/gateways/internal/hybrid-boleto.service.ts` |
| `apps/frontend/src/components/clients/HybridBoletoModal.tsx` |

## Arquivos modificados

| Arquivo |
|---------|
| `apps/backend/src/isp/gateways/gateways.module.ts` |
| `apps/backend/src/isp/clients/client-billing.service.ts` |
| `apps/backend/src/isp/clients/client-billing.controller.ts` |
| `apps/frontend/src/lib/api.ts` |
| `apps/frontend/src/components/clients/ClientBillingTab.tsx` |

---

## Endpoints

```
POST /api/isp/clients/:clientId/billing/:invoiceId/hybrid-boleto
```

Retorna JSON com todos os dados do documento (provider, cliente, cobranca, PIX, multa/juros).

---

## Configuracoes necessarias

1. **Modulo 10.1** — logo e dados do provedor em `/configuracoes/empresa`
2. **Modulo 9.4** — chave PIX em `/configuracoes/gateway` (Cobranca Interna)
3. **Plano de servico** — desconto opcional em "Desconto ate o vencimento"

---

## Deploy

Requer migration 10.1 antes do deploy:

```bash
cd /var/www/provix/apps/backend
node scripts/migrate-module-10-1.js
cd /var/www/provix
./deploy.sh all
```
