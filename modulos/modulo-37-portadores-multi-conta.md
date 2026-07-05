# Modulo 37 — Portadores multi-conta (migration v037)

## Descricao

Preparacao de schema para suportar **N contas portadoras** por provider em `gateway_configs`, unificando o tipo `internal` (antes em `internal_billing_config`) e adicionando referencia explicita em contratos e faturas via `payment_account_id`.

Esta tarefa **cria e testa** a migration v037 apenas no **srv-dev** (`provix_isp_bflink` e `provix_isp_superget_ref`). **Nao aplicada na VPS-BANCO (producao).**

## O que foi implementado

### Migration `v037_payment_accounts_multi.js`

1. **`gateway_configs`**
   - Remove `UNIQUE KEY uq_gateway (gateway)` se existir (checagem via `information_schema.STATISTICS`)
   - Adiciona `apelido VARCHAR(100) NULL`
   - Adiciona `is_default TINYINT(1) NOT NULL DEFAULT 0`
   - Altera ENUM `gateway` para incluir `'internal'` com `COLLATE utf8mb4_unicode_ci` (compativel com `contracts.gateway` e `invoices.gateway`)

2. **Migracao `internal_billing_config` → `gateway_configs`**
   - So executa se a tabela existir, tiver linhas e ainda nao houver `gateway = 'internal'` em `gateway_configs`
   - Mapeia `pix_key`, `active`, `fine_percent`, `daily_interest_percent` (se colunas existirem), `apelido` ← `merchant_name`
   - `client_id`/`client_secret` = `'internal'` (NOT NULL em `gateway_configs`)
   - Primeira linha migrada recebe `is_default = 1`

3. **`is_default` automatico**
   - Se existe **exatamente 1** linha por `gateway` e nenhuma marcada como padrao → `is_default = 1`
   - Se existem **2+** linhas do mesmo tipo sem padrao → log `AVISO` e pula (decisao manual)

4. **`contracts` e `invoices`**
   - Coluna `payment_account_id INT UNSIGNED NULL`
   - FK `fk_contracts_payment_account` / `fk_invoices_payment_account` → `gateway_configs(id)` ON DELETE SET NULL
   - Backfill: `payment_account_id` ← conta `is_default = 1` do mesmo `gateway`; casos sem match contam como aviso, nao falham a migration

### Legado preservado (decisao Luiz)

- Colunas `contracts.gateway` e `invoices.gateway` **mantidas**
- Tabela `internal_billing_config` **mantida**

## Decisoes de idempotencia

| Passo | Checagem antes de executar |
|-------|---------------------------|
| DROP `uq_gateway` | `information_schema.STATISTICS` INDEX_NAME = `uq_gateway` |
| ADD colunas | `information_schema.COLUMNS` |
| MODIFY ENUM | Pula se ja tem `'internal'` **e** collation `utf8mb4_unicode_ci` |
| Migrar internal | Tabela existe + COUNT > 0 + zero linhas `gateway='internal'` |
| ADD FK | `information_schema.TABLE_CONSTRAINTS` |
| Backfill | Apenas linhas com `gateway IS NOT NULL AND payment_account_id IS NULL` |

Reexecucao com `--slug=X` sempre chama `applyToSchema` (padrao v004/v009); registro em `schema_migrations` atualizado com `ON DUPLICATE KEY UPDATE`.

### Correcao durante testes

Primeira execucao em bflink falhou no backfill por **collation mismatch**: `gateway_configs.gateway` ficou `utf8mb4_uca1400_ai_ci` apos MODIFY ENUM sem COLLATE explicito. Corrigido com `COLLATE utf8mb4_unicode_ci` no MODIFY e `COLLATE` explicito no JOIN do backfill.

## Arquivos

| Acao | Arquivo |
|------|---------|
| Criado | `apps/backend/scripts/migrations/v037_payment_accounts_multi.js` |
| Criado | `modulos/modulo-37-portadores-multi-conta.md` |

## Endpoints

Nenhum — apenas migration de schema.

## PASSO 1 — Inspecao (bflink, pre-migration)

- `gateway_configs`: ENUM `('efi','asaas','sicoob')`, UNIQUE `uq_gateway`, **0 linhas**
- `internal_billing_config`: existe, **0 linhas**
- `contracts.gateway`: ENUM com `internal`, sem `payment_account_id`
- `invoices.gateway`: idem

## PASSO 3 — Teste bflink com dado sintetico

### 1a execucao (schema vazio)

Migration aplicada sem erro com 0 linhas em todas as tabelas envolvidas.

### Dado sintetico inserido

- `service_plans`: Plano Teste v037
- `clients`: Cliente Teste v037
- `gateway_configs`: id=1, gateway=efi, client_id=teste_id, is_default=0
- `contracts`: id=1, gateway=efi, payment_account_id=NULL
- `invoices`: id=1, gateway=efi, payment_account_id=NULL

### ANTES do re-run v037

```
gateway_configs: id=1, gateway=efi, is_default=0
contracts:       id=1, gateway=efi, payment_account_id=NULL
invoices:        id=1, gateway=efi, payment_account_id=NULL
```

### DEPOIS do re-run v037 (idempotente)

```
gateway_configs: id=1, gateway=efi, is_default=1   ← marcado padrao (unica conta efi)
contracts:       id=1, gateway=efi, payment_account_id=1
invoices:        id=1, gateway=efi, payment_account_id=1
```

Log da migration:
- `OK: is_default=1 para unica conta gateway=efi`
- `OK: contracts.payment_account_id backfill (1 atualizado(s))`
- `OK: invoices.payment_account_id backfill (1 atualizado(s))`

## PASSO 4 — Validacao estrutural superget_ref

Migration aplicada em `provix_isp_superget_ref` (47 tabelas, sem dados reais) **sem erro**.

Colunas novas confirmadas; colunas extras de producao **preservadas**:
- `gateway_configs`: `fine_percent`, `daily_interest_percent`, colunas `sicoob_*`
- `contracts`: `nfcom_grupo_fiscal_id`, `device_type`, `portal_password_hash`, etc.
- `invoices`: colunas de cancelamento, `boleto_pdf`, etc.

### SHOW CREATE TABLE (pos-v037)

Ver evidencia literal no relatorio final desta tarefa ou executar:

```bash
mysql -u provix -p provix_isp_superget_ref -e "SHOW CREATE TABLE gateway_configs\G"
mysql -u provix -p provix_isp_superget_ref -e "SHOW CREATE TABLE contracts\G"
mysql -u provix -p provix_isp_superget_ref -e "SHOW CREATE TABLE invoices\G"
```

## Observacoes

- SSH loopback `root@170.233.123.26` retorna Permission denied; shell local confirma hostname `srv-dev` e IP `170.233.123.26`
- `superget_ref` nao e slug de provider em `provix_core.providers`; aplicado via `--slug=superget_ref` (schema `provix_isp_superget_ref`)
- Proximo passo (fora desta tarefa): alterar backend/frontend para usar `payment_account_id` e CRUD multi-conta
