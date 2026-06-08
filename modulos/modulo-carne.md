# Modulo — Carne de Pagamento com Proporcional

**Status:** Concluido  
**Data:** 08/06/2026

---

## O que foi implementado

### 1. Calculo proporcional da primeira parcela

Servico `CarneService.calculateProportional()` com regras:

| Situacao | Comportamento |
|---|---|
| Dias ate vencimento <= 5 | Sem proporcional — primeira parcela no mes seguinte |
| Ativado apos o dia de vencimento | Sem proporcional — primeira parcela no mes seguinte |
| Ativado exatamente no dia do vencimento | Sem proporcional — primeira parcela no mes seguinte |
| Proporcional calculado < R$ 5,00 | Sem proporcional — primeira parcela no mes seguinte |
| Demais casos | Gera proporcional normalmente |

Formula: `(valor / dias_do_mes) x dias_restantes`

### 2. Geracao do carne (Cobranca Interna)

- Cria N faturas em `invoices` com `gateway=internal` e `payment_method=pix`
- Gera QR Code PIX para cada parcela via `InternalBillingService`
- Retorna dados da capa + parcelas com PIX para impressao

### 3. Modal ao ativar contrato

- Na pagina do contrato (`/clientes/:id/contratos/:contractId`)
- Exibido ao clicar **Ativar** quando `gateway=internal` ou `payment_type=carne` e Cobranca Interna configurada
- Opcoes: gerar carne agora, preview, ativar sem carne

### 4. Botao Gerar Carne manual

- Na aba **Financeiro** do cliente, ao lado dos botoes de cobranca
- Disponivel quando Cobranca Interna esta configurada

### 5. Capa e impressao

- Componente `CarneCover` com dados do cliente e provedor
- Impressao completa: capa + boletos PIX (uma pagina por parcela)
- Utilitario `carne-print.ts` com `printCarneCompleto()`

---

## Endpoints

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/isp/contracts/:contractId/carne/preview?months=` | Preview das parcelas |
| POST | `/api/isp/contracts/:contractId/carne/generate` | Gerar carne (body: `{ months }`) |

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/backend/src/isp/financial/carne.service.ts` |
| `apps/backend/src/isp/financial/financial.module.ts` |
| `apps/frontend/src/components/clients/CarneModal.tsx` |
| `apps/frontend/src/components/clients/CarneCover.tsx` |
| `apps/frontend/src/lib/carne-print.ts` |

## Arquivos modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/isp/contracts/contracts.module.ts` | import FinancialModule |
| `apps/backend/src/isp/contracts/contracts.controller.ts` | endpoints carne/preview e carne/generate |
| `apps/frontend/src/lib/api.ts` | previewCarne, generateCarne |
| `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx` | modal ao ativar |
| `apps/frontend/src/components/clients/ClientBillingTab.tsx` | botao Gerar Carne |

---

## Deploy

```bash
cd /var/www/provix
./deploy.sh all
```

### Validar

1. Contrato com `gateway=internal` e `payment_type=carne`
2. Clicar em **Ativar** — modal do carne deve aparecer
3. Selecionar 6 meses e **Ver Preview** — verificar proporcional
4. **Confirmar e Ativar** — faturas na aba Financeiro
5. **Imprimir Carne Completo** — capa + boletos PIX

---

## Observacoes

- Requer Cobranca Interna configurada (`internal_billing_config`)
- Parcelas: 1 a 24 meses (padrao 6 ou 12)
- IDs de fatura sao INT AUTO_INCREMENT (nao UUID)
- Nao altera `generateAutoBoletoIfConfigured` existente (Efi/Asaas)
