# Modulo 104 — Gate bflink obrigatorio em releaseVersion

**Nome:** Exigir sucesso no schema bflink antes de liberar migration
**Data:** 30/08/2026
**Status:** codigo no srv-dev, commit local; sem deploy em producao nesta tarefa

---

## Descricao / risco original

`MigrationsService.releaseVersion` liberava uma versao (`schema_migration_versions.status = 'released'`) se **qualquer** slug tivesse `schema_migrations.status = 'success'`.

O bflink e o ambiente de homologacao (sem clientes reais, sem cobranca real). Sem o gate, um provedor de producao poderia ser o primeiro lugar onde uma migration era considerada "testada", e a versao sairia para os demais.

## O que foi alterado

Em `releaseVersion`, a checagem de "pelo menos um slug com sucesso" permanece. Foi adicionada uma segunda checagem: precisa existir registro `slug = 'bflink'` com `status = 'success'` para aquela versao. Caso contrario, `BadRequestException` 400 com mensagem explicita pedindo teste no bflink.

`applyVersionToAll` e a execucao dos scripts `.js` nao foram alterados.

## Arquivos modificados

- `apps/backend/src/super-admin/migrations/migrations.service.ts`

## Arquivos criados

- `modulos/modulo-104-fix-gate-bflink-release.md`

## Endpoints

Nenhum endpoint novo. Comportamento de `POST /api/super-admin/migrations/:version/release`:

- nenhum slug com success -> 400 (mensagem antiga)
- outros slugs com success, bflink ausente ou nao-success -> 400 (gate bflink)
- bflink com success (e pelo menos um success, o que ja inclui o bflink) -> libera

## v067 / v068

v068 foi liberada **antes** desta correcao, de forma legitima: bflink ja tinha `success` (junto com os outros 5 schemas). O status `released` de v067 e v068 em producao **nao foi revertido nem alterado**. Esta correcao vale daqui pra frente.

## Teste (srv-dev, registros ficticios `v999`)

A coluna `version` e `varchar(10)`, entao o identificador usado foi `v999` (nao `v999_teste_gate_bflink`). Sem arquivo `.js` de migration.

1. Version `testing` + slug `nao-bflink` success, sem bflink -> POST release -> 400, status permanece `testing`.
2. Inclusao de bflink success -> POST release -> aceito (`released`).
3. DELETE dos registros `v999` em `schema_migrations` e `schema_migration_versions`. Contagens finais = 0.

Producao nao recebeu `v999`.
