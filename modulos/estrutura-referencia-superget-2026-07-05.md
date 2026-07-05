# Estrutura de referencia — provix_isp_superget (producao)

**Data:** 05/07/2026  
**Origem:** VPS-BANCO (`187.77.238.94`) — schema `provix_isp_superget`  
**Destino:** srv-dev — schema isolado `provix_isp_superget_ref`  
**Tipo:** somente estrutura (`mysqldump --no-data`), sem dados de clientes/faturas

---

## Procedimento

### Passo 1 — Dump via SSH (unica operacao na VPS-BANCO)

Executado a partir do srv-dev (`170.233.123.26`):

```bash
ssh root@187.77.238.94 \
  "mysqldump -u provix -p'***' --no-data --routines --triggers provix_isp_superget" \
  > /var/www/provix/backups/superget_estrutura_20260705_013039.sql
```

**Arquivo gerado:**

| Item | Valor |
|------|-------|
| Caminho | `/var/www/provix/backups/superget_estrutura_20260705_013039.sql` |
| Tamanho | 62K |
| Linhas | 1363 |

**Validacao:** primeiras linhas contem apenas DDL (`DROP TABLE`, `CREATE TABLE`).  
**Grep `^INSERT INTO`:** nenhuma ocorrencia — nenhum dado exportado.

> Nota: `CREATE TABLE` inclui metadados `AUTO_INCREMENT=N` herdados da producao (proximo ID), mas **sem linhas de dados**.

### Passo 2 — Import no srv-dev

```bash
CREATE DATABASE provix_isp_superget_ref ...
mysql provix_isp_superget_ref < superget_estrutura_20260705_013039.sql
```

**Tabelas criadas (47):**

```
access_logs, activity_logs, authorized_onus, client_documents, client_notes,
clients, comodato_templates, comodatos, company_settings, contract_models,
contract_onus, contract_stock_items, contracts, fin_accounts_payable,
fin_accounts_receivable, fin_categories, fin_expense_subtypes, fin_financing,
fin_financing_installments, fin_transactions, gateway_configs,
internal_billing_config, invoices, isp_settings, isp_users, nas,
nfcom_grupos_fiscais, nfcoms, occurrence_service_orders, occurrences,
olt_templates, olts, payment_promises, pops, pppoe_auth_logs, pppoe_sessions,
provider_settings, saved_reports, service_orders, service_plans, stock_items,
stock_locations, stock_movements, stock_products, support_tickets,
ticket_messages, user_sessions
```

**Contagem de dados (schema vazio):**

| Tabela | COUNT(*) |
|--------|----------|
| clients | 0 |
| contracts | 0 |
| invoices | 0 |

---

## Passo 3 — Comparacao estrutural

### gateway_configs — colunas sicoob (todas presentes)

```
sicoob_cert_path
sicoob_conta_cedente
sicoob_numero_conta
sicoob_numero_contrato_cobranca
sicoob_numero_cooperativa
sicoob_pix_key
```

ENUM `gateway`: `'efi','asaas','sicoob'`  
Extras vs bflink recriado (v001): `fine_percent`, `daily_interest_percent`

### contracts

- Coluna `gateway` presente: `ENUM('efi','asaas','internal','sicoob')`
- Coluna `payment_type` presente
- Extras vs v001 isolado: `nfcom_grupo_fiscal_id`, `status_changed_at`, `device_type`, `device_access_port`, `portal_password_hash`

### invoices

- Coluna `gateway`: `ENUM('efi','asaas','internal','sicoob')`
- `boleto_pdf`: `LONGTEXT`
- Colunas de cancelamento: `cancelled_at`, `cancelled_by`, `cancelled_by_id`, `cancellation_reason`

---

## Comparacao rapida: bflink (v001 srv-dev) vs superget_ref (producao)

| Aspecto | provix_isp_bflink (recriado v001) | provix_isp_superget_ref |
|---------|-----------------------------------|-------------------------|
| Tabelas | 31 | 47 |
| olts / nfcoms / stock_* | ausentes | presentes |
| PK clients/contracts/invoices | INT UNSIGNED | INT UNSIGNED |
| gateway_configs sicoob | sim | sim + fine_percent |

---

## Observacoes

- Nenhuma escrita foi executada na VPS-BANCO alem do `mysqldump --no-data` (leitura).
- Schema `provix_isp_bflink` no srv-dev **nao foi alterado**.
- Arquivo `.sql` permanece em `/var/www/provix/backups/` como referencia permanente.
- Uso previsto: baseline para testar migrations futuras contra forma real de producao.
