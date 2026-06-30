# Correcao — Liberacao de versao em qualquer provedor

**Data:** 29/06/2026  
**Tipo:** Correcao de bug  
**Modulo relacionado:** Migrations versionadas (Super Admin)

---

## Bug

O metodo `releaseVersion` em `migrations.service.ts` exigia que a migration tivesse `status='success'` **especificamente no slug `bflink`** antes de permitir liberar a versao para producao. Provedores de teste diferentes do bflink (ex.: superget, mkauth-import-test) nao permitiam liberacao mesmo com teste bem-sucedido.

```typescript
// ANTES (bug)
WHERE slug = 'bflink' AND version = ? AND status = 'success'
```

---

## Correcao

```typescript
// DEPOIS
WHERE version = ? AND status = 'success'
```

Mensagem de erro atualizada para: *"Versao nao pode ser liberada — ainda nao foi testada com sucesso em nenhum provedor"*.

---

## Arquivos alterados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/super-admin/migrations/migrations.service.ts` | Apenas metodo `releaseVersion` |
| `apps/frontend/src/app/(admin)/super-admin/migrations/page.tsx` | Texto do modal + listagem de provedores com success no modal de liberacao |

**Nao alterados (conforme escopo):** `applyVersionToAll`, `getVersions`, `getProviderMigrationStatus`, `v001_schema_base.js`.

---

## Evidencia de teste (servidor dev — `hostname -I`: 170.233.123.26)

**Revalidacao 25/06/2026:** cenario `v033` com `success` **apenas** em `provedor-teste-mig` (zero registros para `bflink`).

```text
QUERY_ANTIGA (slug = 'bflink'): 0 linhas
QUERY_NOVA (qualquer provedor): 1 linha — provedor-teste-mig

MigrationsService.releaseVersion('v033', 'cursor-teste-regressao')
→ {"message":"Versao v033 liberada para producao por cursor-teste-regressao"}

schema_migration_versions: v033 status=released (revertido para testing apos o teste)
```

Dados sinteticos de teste removidos ao final (`provedor-teste-mig`, `schema_migrations` v033).

---

## Grep pos-correcao (`apps/backend/src` + `apps/frontend/src`)

Nenhuma ocorrencia de `bflink` como **logica condicional** no backend.

No frontend restam apenas:
- `LoginForm.tsx` — placeholder de exemplo de login

**Atualizacao 29/06/2026:** `developer-manual.ts` secao 6 atualizada — liberacao exige success em qualquer provedor, nao obrigatoriamente bflink.

**Limpeza dados de teste v033 (dev):** removidos `provedor-teste-mig` de `providers`, registro `schema_migrations` v033/success, e `schema_migration_versions` v033 revertido para `testing`.
