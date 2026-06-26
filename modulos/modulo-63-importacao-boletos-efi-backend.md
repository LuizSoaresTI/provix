# Modulo 63 — Importacao de boletos Efi/Gerencianet (Backend)

## Descricao

Importacao de boletos historicos a partir do Relatorio Expresso (XLS) da Efi/Gerencianet, em duas etapas: **previa** (sem gravar) e **confirmacao** (grava invoices).

**Prompt 1 de 2** — somente backend. Frontend no prompt 2.

---

## Endpoints

| Metodo | Rota | Descricao |
|--------|------|-----------|
| POST | `/api/isp/invoices/import-efi/preview` | Upload XLS multipart (`file`), retorna previa |
| POST | `/api/isp/invoices/import-efi/commit` | Body JSON com `lines[]`, grava faturas |

**Permissao:** `JwtAuthGuard` + `RolesGuard` — roles `admin` e `financial`.

**Upload:** `FileInterceptor`, `memoryStorage`, limite 5MB (mesmo padrao de outros uploads).

---

## Arquivos criados

| Arquivo | Funcao |
|---------|--------|
| `efi-import-column.util.ts` | Leitura XLS (`xlsx`), mapeamento flexivel de colunas, parse de datas/valores/status |
| `efi-import.service.ts` | `preview()` e `commit()` |
| `dto/commit-efi-import.dto.ts` | Validacao do body do commit |
| `scripts/test-efi-import-modulo63.js` | Script de teste automatizado |

## Arquivos modificados

| Arquivo | Alteracao |
|---------|-----------|
| `invoices.controller.ts` | Rotas `import-efi/preview` e `import-efi/commit` (antes de `:id`) |
| `invoices.module.ts` | Registro `EfiImportService` |
| `package.json` / `package-lock.json` | Dependencia `xlsx@^0.18.5` |

---

## Mapeamento de colunas (flexivel)

Headers normalizados (sem acento, lowercase, so alfanumerico). Exemplos aceitos:

| Campo | Aliases |
|-------|---------|
| Nome | nome, cliente, razao social |
| Documento | documento, cpf/cnpj, doc cliente |
| Nº Cobranca | n cobranca, numero cobranca, charge id |
| Valor Total | valor total, valor |
| Status | status, situacao |
| Vencimento | data vencimento do boleto, vencimento |
| Valor Pago | valor pago, valor recebido |
| Data Pagamento | data de pagamento, data pagamento |
| Codigo de Barras | codigo de barras, linha digitavel |
| Juros / Multa / Desconto | juros, multa, desconto |

## Status Efi → Provix

| Efi (exemplos) | Provix |
|----------------|--------|
| pago, liquidado, recebido | `paid` |
| aguardando, pendente, em aberto | `pending` |
| vencido, atrasado | `overdue` |
| cancelado, estornado | `cancelled` |
| nao reconhecido | `revisar` (nao importa no commit) |

## INSERT na confirmacao

Campos gravados: `contract_id`, `client_id`, `reference_month` (mes do vencimento), `amount`, `total` (valor pago se `paid`), `discount`, `fine`, `interest`, `status`, `due_date`, `gateway='efi'`, `gateway_charge_id`, `boleto_barcode`, `paid_at`/`gateway_paid_at` (se pago), `payment_method='boleto'`, `notes` com data da importacao.

**Duplicidade:** pula se ja existir `gateway='efi'` + mesmo `gateway_charge_id`.

**Validacoes commit:** `client_id` e `contract_id` obrigatorios; contrato deve pertencer ao cliente.

---

## Testes (bflink — 26/06/2026)

XLS de teste com 3 linhas:

| Linha | Cenario | Resultado previa |
|-------|---------|------------------|
| CPF 075.252.974-95, status Pago | Cliente real bflink | `can_import: true`, contrato 4 |
| CPF 00000000000 | Cliente inexistente | `can_import: false` |
| Status STATUS_DESCONHECIDO_XYZ | Status desconhecido | `status_mapped: revisar`, `can_import: false` |

**Commit 1:** 1 invoice criada (`TEST-EFI-IMPORT-63-001`, id=27).  
**Commit 2:** 0 importadas, 1 pulada (duplicada).  
**Cleanup:** invoice de teste removida apos validacao.

---

## Deploy

```bash
./deploy.sh backend
```

VPS-APP `187.77.237.188`.

## Proximo passo

Prompt 2 — frontend: upload XLS, tela de previa editavel, botao confirmar importacao.
