# Recriacao do schema provix_isp_bflink (srv-dev)

**Data:** 05/07/2026  
**Servidor:** srv-dev (`170.233.123.26`)  
**Autorizacao:** Luiz — ambiente de teste, sem dados de producao

---

## Motivo

O schema `provix_isp_bflink` no srv-dev era um dump legado com IDs `char(36)` (UUID), anterior a migracao para `INT UNSIGNED AUTO_INCREMENT`. Faltavam dezenas de tabelas e colunas consolidadas no `create-schema.js` atual (ex.: `contracts.gateway`, colunas `sicoob_*`, `internal_billing_config`, modulos financeiro, access_logs).

---

## Estado anterior (auditoria)

**16 tabelas**, PKs UUID:

| Tabela | COUNT(*) |
|--------|----------|
| clients | 2 |
| contracts | 1 |
| invoices | 1 |
| isp_users | 1 |
| service_plans | 1 |
| pops | 1 |
| nas | 1 |
| gateway_configs | 0 |
| isp_settings | 6 |
| service_orders | 1 |

Tabelas legado extras (nao presentes no create-schema atual): `mikrotik_routers`, `network_nodes`.

---

## Backup gerado

```
/var/www/provix/backups/bflink_legado_pre_recriacao_20260705_012659.sql
Tamanho: 28K
```

Comando:

```bash
mysqldump -u provix -p'***' --single-transaction --routines --triggers provix_isp_bflink \
  > /var/www/provix/backups/bflink_legado_pre_recriacao_20260705_012659.sql
```

---

## Procedimento executado

1. `DROP DATABASE IF EXISTS provix_isp_bflink`
2. Recriacao via script oficial v001:

```bash
cd /var/www/provix/apps/backend
node scripts/migrations/v001_schema_base.js --slug=bflink
```

O v001 invoca `createSchema()` de `scripts/migrations/lib/create-schema.js` — mesmo fluxo base de provisionamento de provider novo (`SchemaService.createProviderSchema` comeca por este script).

**Observacao sobre create-schema.js:** contem **31 tabelas ISP** consolidadas (gateway sicoob, fin_*, access_logs, cancellation em invoices, etc.). Tabelas de modulos posteriores (ex.: `olts`, `nfcoms`, `stock_*`, `provider_settings`) continuam dependendo das migrations v002+ e **nao** fazem parte do v001 isolado.

---

## Resultado

**31 tabelas criadas:**

```
access_logs, activity_logs, client_documents, client_notes, clients, comodatos,
company_settings, contract_models, contracts, fin_accounts_payable,
fin_accounts_receivable, fin_categories, fin_expense_subtypes, fin_financing,
fin_financing_installments, fin_transactions, gateway_configs,
internal_billing_config, invoices, isp_settings, isp_users, nas,
occurrence_service_orders, occurrences, pops, pppoe_sessions, service_orders,
service_plans, support_tickets, ticket_messages, user_sessions
```

### Confirmacao de PKs

| Tabela | PK |
|--------|-----|
| clients | `int(10) unsigned NOT NULL AUTO_INCREMENT` |
| contracts | `int(10) unsigned NOT NULL AUTO_INCREMENT` |
| invoices | `int(10) unsigned NOT NULL AUTO_INCREMENT` |

### gateway_configs

- ENUM `gateway`: `'efi','asaas','sicoob'`
- Colunas `sicoob_*` presentes (`sicoob_cert_path`, `sicoob_conta_cedente`, `sicoob_numero_contrato_cobranca`, etc.)

### Provider em provix_core

| slug | status | db_schema |
|------|--------|-----------|
| bflink | trial | provix_isp_bflink |

(Nao alterado — registro permanece correto.)

### Admin inicial

Criado automaticamente por `createSchema()` (mesmo processo de provider novo — senha aleatoria via `generateAdminPassword()`):

| Campo | Valor |
|-------|-------|
| Email | admin@bflink.local |
| Login | admin.bflink |
| Senha | `#ZQrqqNNpbHT` |
| Role | admin |

### schema_migrations

| slug | version | status |
|------|---------|--------|
| bflink | v001 | success |

---

## Proximos passos (fora desta tarefa)

- Aplicar migrations v002–v035 conforme necessidade (OLT, NFCom, estoque, etc.)
- Luiz cadastra clientes/contratos de teste manualmente se precisar
