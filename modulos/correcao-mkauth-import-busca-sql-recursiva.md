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

## Validacao (VPS-APP, 28/06/2026)

Commit: `1e135f96eda0987c0da4d727ddeb4b7c8a50a2fc`

Fixture com estrutura `{uuid}/opt/mk-auth/bckp/*.sql` via endpoint real:
- Upload: 7 SQLs encontrados recursivamente, `missingTables: []`
- Preview `mkauth-import-test`: NAS=2, planos=3 (1 revisao ALUGUEL_CASA), clientes=3, contratos=3, faturas=3

O `.maz` real do Luiz nao estava no servidor nesta sessao — reenviar pela tela para validar com dados reais.