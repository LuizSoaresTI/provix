# Modulo — Migrations Versionadas

**Status:** Ativo

## Visao geral

O Provix usa migrations versionadas por provedor, registradas em `provix_core.schema_migrations`.

Cada provedor (`provix_isp_{slug}`) recebe as migrations em ordem:

| Versao | Arquivo | Descricao | Status |
|--------|---------|-----------|--------|
| v001 | `scripts/migrations/v001_schema_base.js` | Schema base completo (INT AUTO_INCREMENT) | Liberado |
| v002 | `scripts/migrations/v002_modulo_olt.js` | OLTs, contract_onus, olt_templates, authorized_onus | Liberado |
| v003 | `scripts/migrations/v003_modulo_relatorios.js` | pppoe_auth_logs, saved_reports | Em teste |
| v004 | `scripts/migrations/v004_junho_2026.js` | Colunas junho/2026 + authorized_onus (consolidacao) | Em teste |

## Estrutura de IDs (v001 — atualizado jun/2026)

Tabelas com INT UNSIGNED AUTO_INCREMENT:

- `clients`
- `contracts`
- `invoices`
- `service_plans`
- `isp_users`
- `pops`, `nas`, `service_orders`, `occurrences`, etc.

**Removido:** UUID (CHAR 36) em clients, contracts, invoices e service_plans.

## Biblioteca compartilhada

- `scripts/migrations/lib/create-schema.js` — DDL completo do schema v001
- `scripts/migrations/lib/connection.js` — conexao MariaDB
- `scripts/migrations/lib/control-tables.js` — registro em schema_migrations

## Script de recriacao (emergencia)

Para dropar e recriar um schema de provedor (perda total de dados):

```bash
node scripts/recreate-schema-int-ids.js --slug=SLUG
```

Usado em `bflink` em 05/06/2026 para migrar de UUID para INT.

## v004 — Colunas Junho/2026 (08/06/2026)

Consolida migrations pontuais de junho/2026 em um unico script versionado.

### Tabelas alteradas

- `contracts`: gateway, payment_type, portal_password_hash, device_type, device_access_port
- `invoices`: paid_by, paid_by_id
- `clients`: asaas_customer_id
- `service_plans`: early_payment_discount, mikrotik_profile
- `gateway_configs`: auto_boleto, auto_boleto_months, block_days_after_due, fine_percent, daily_interest_percent
- `internal_billing_config`: fine_percent, daily_interest_percent

### Tabelas criadas

- `authorized_onus`: registro de ONUs provisionadas (ja na v002; v004 garante com IF NOT EXISTS)

### Observacoes

- Todos os comandos usam `ADD COLUMN IF NOT EXISTS` e `CREATE TABLE IF NOT EXISTS` — seguro para provedores que ja receberam migrations pontuais anteriores
- `mikrotik_synced` e `mikrotik_sync_error` ja existem na v001 — **nao** incluidos na v004 (o prompt citava `mikrotik_sync`, nome incorreto no schema real)

### Uso

```bash
cd apps/backend
node scripts/migrations/v004_junho_2026.js --slug=bflink
node scripts/migrations/v004_junho_2026.js --all
```

### Verificacao no bflink (antes da v004)

Colunas ja presentes via migrations pontuais: gateway, payment_type, portal_password_hash, device_type, device_access_port, mikrotik_synced, authorized_onus, service_plans (mikrotik_profile, early_payment_discount), invoices (paid_by, paid_by_id), clients (asaas_customer_id), internal_billing_config (fine_percent, daily_interest_percent).

Pendente em bflink/superget: `gateway_configs.fine_percent` e `gateway_configs.daily_interest_percent`.

## Historico

- **05/06/2026** — Correcao critica: v001 reescrita com INT AUTO_INCREMENT; v002 contract_id INT; script recreate-schema-int-ids.js
- **08/06/2026** — v004 consolidacao colunas junho/2026
- Ver `modulos/correcao-int-auto-increment.md` para detalhes completos
