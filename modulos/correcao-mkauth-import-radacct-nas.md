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

Arquivo real (importId 885df7b2): ver resultado apos deploy.
