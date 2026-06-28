# Correcao — INSERT sem lista de colunas (dumps mysqldump MK-Auth)

## Problema

Previa do arquivo real mostrava NAS=2 mas Planos=0, Clientes=0, Contratos=0, Faturas=0 (84336 skipped).

## Causa raiz

Dumps reais do MK-Auth (mysqldump) usam `INSERT INTO tabela VALUES (...)` **sem** lista de colunas. O parser extraia valores posicionais em `{ __values }` e o mapper esperava campos nomeados (`row.nome`, `row.login`, etc.) — todos ignorados.

Os fixtures de teste (modulo 66) usavam `INSERT INTO tabela (col1,col2) VALUES` com colunas explicitas, por isso passavam nos testes sinteticos.

O unico aviso visivel na tela era a contagem "1" — mensagem real: `sis_cliente: INSERT malformado ignorado (bloco 1098)` (1 cliente com INSERT corrompido; nao era a causa dos zeros).

## Correcao

- `sql-parse.util.js`: `extractCreateTableColumns()` le ordem das colunas do `CREATE TABLE` no proprio dump
- `extractInserts()` mapeia VALUES posicionais para objeto nomeado quando INSERT nao traz colunas
- Frontend: exibe texto completo de cada aviso em `parse_errors`

## Validacao (arquivo real, importId 885df7b2, VPS-APP)

Commit: `782ac5e4a56e2406bc162ade0211bbe6f40060f9`

| Entidade | Antes | Depois | Esperado |
|----------|-------|--------|----------|
| Planos | 0 | 15 | ~15 |
| Clientes | 0 | 1768 | ~1833 |
| Contratos | 0 | 1768 | ~1833 |
| Faturas | 0 | 82736 (+1600 skipped) | ~84336 |

Aviso restante: `sis_cliente: INSERT malformado ignorado (bloco 1098)` — 1 INSERT corrompido (~65 clientes a menos que o total de INSERTs no arquivo).
