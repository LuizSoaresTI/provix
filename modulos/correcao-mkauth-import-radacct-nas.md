# Correcao — radacct sem mapeamento de colunas (0% NAS resolvido)

## Causa raiz

`parseRadacctLatest()` chamava `extractInserts(sqlChunk, 'radacct')` **sem** `schemaColumns` do CREATE TABLE.

Dumps reais MK-Auth usam `INSERT INTO radacct VALUES (...)` sem lista de colunas. O parser retornava `{ __values: [...] }` e `row.username` / `row.nasipaddress` ficavam `undefined` — **0 sessoes** no Map, 100% dos clientes com "Sem sessao radacct".

Com schema aplicado, exemplo parseado:
- `username`: `pedrohenrique.silva`
- `nasipaddress`: `10.200.0.1`

## Correcao

- `readSchemaHeader()` — le CREATE TABLE do cabecalho do radacct.sql (256KB)
- `extractInserts(..., schemaColumns)` no streaming radacct
- Fallback sem CREATE TABLE para fixtures com colunas explicitas no INSERT
- Fim de statement com `findSqlStatementEnd` (sem `includes(';')` ingenuo)

## Validacao

Arquivo real (importId 885df7b2), commit `b00d908306c5d143e3155c09f6ca17163fb0c548`:

| Metrica | Antes | Depois |
|---------|-------|--------|
| Sessoes radacct parseadas | 0 | 1214 |
| IPs unicos no radacct | — | 10.200.0.1, 10.204.220.14 |
| Clientes com NAS resolvido | 0 (100% sem) | **1202** / 1768 |
| Clientes sem sessao radacct | 1768 | **566** (legitimo: sem conexao no dump) |

Matching confirmado: `pedrohenrique.silva` -> nasip `10.200.0.1` -> nas.nasname `10.200.0.1`
