# Correcao — busca recursiva de .sql na importacao MK-Auth

## Problema

A extracao do `.maz` (modulo 67) assumia que os `.sql` estariam na raiz da extracao ou em subpastas imediatas (`resolveSqlRoot`). Backups reais do MK-Auth podem extrair para caminhos como `{uuid}/opt/mk-auth/bckp/`, fazendo o upload falhar com "Nenhum arquivo .sql encontrado" mesmo com os arquivos presentes.

## Correcao

- `parser.js`: busca recursiva por `*.sql` em toda a arvore extraida; identificacao pelo nome do arquivo (`sis_cliente.sql`, etc.)
- `discoverExpectedSqlFiles()`: mapeia tabelas esperadas e reporta `missing` sem abortar
- `resolveExtractionRoot()`: aponta para a pasta de extracao (`{importId}/sql`), sem assumir onde estao os `.sql`
- `import-service.js`: previa inclui `missing_tables` e `sql_files_found` na API
- `mkauth-import.service.ts`: upload valida com busca recursiva; retorna `missingTables` e caminhos relativos encontrados

## Arquivos alterados

- `apps/backend/scripts/mkauth-import/parser.js`
- `apps/backend/scripts/mkauth-import/import-service.js`
- `apps/backend/src/super-admin/mkauth-import/mkauth-import.service.ts`
