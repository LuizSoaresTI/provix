# Correcao — MK-Auth forcar substitui lote (nao empilha)

**Data:** 28/06/2026

## Problema

`--forcar` permitia commit com dados existentes mas apenas **empilhava** novos registros. Multiplas rodadas no `mkauth-import-test` geraram ~165.475 faturas (2x ~82.736).

## Solucao

- Tabelas `mkauth_import_batches` e `mkauth_import_entities` (migration v032)
- Cada commit grava `batch_uuid` e rastreia IDs criados
- Com `--forcar`: remove lote MK-Auth anterior (entity log + fallback por `notes`) e insere o novo
- Dados manuais (sem marcador MK-Auth) bloqueiam o forcar ate `confirmarDadosManuais=true`

## Arquivos

- `batch-tracker.js`, `v032_mkauth_import_batches.js`
- `import-service.js`, `reset-test-provider-data.js`
- DTO/API commit + label na tela Super Admin
