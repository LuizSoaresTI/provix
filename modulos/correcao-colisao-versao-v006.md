# Correcao — Colisao de versao v006 (access_logs vs Sicoob)

**Data:** 05/07/2026

---

## Descricao

Dois scripts de migration registravam internamente `const VERSION = 'v006'`:

| Arquivo | Conteudo |
|---------|----------|
| `v006_access_logs.js` | Tabelas `access_logs` e `user_sessions` |
| `v006b_sicoob_gateway.js` | Gateway Sicoob — colunas `sicoob_*`, ENUMs |

A tabela `provix_core.schema_migrations` possui `UNIQUE KEY uq_slug_version (slug, version)`, impedindo registrar ambas as migrations com a mesma versao por provedor.

## Decisao

- **Manter** `v006b_sicoob_gateway.js` como **v006** — migrations v007 e v010 dependem das colunas Sicoob criadas por esse script.
- **Renumerar** access_logs de v006 para **v036** (proxima versao livre apos v035).

## O que foi alterado

| Acao | Detalhe |
|------|---------|
| Renomeado | `apps/backend/scripts/migrations/v006_access_logs.js` → `v036_access_logs.js` |
| Constante | `VERSION = 'v036'` |
| Metadado | `SCRIPT_PATH = 'scripts/migrations/v036_access_logs.js'` |
| SQL | Inalterado (`CREATE TABLE IF NOT EXISTS` para `access_logs` e `user_sessions`) |

## Arquivos modificados

- `apps/backend/scripts/migrations/v036_access_logs.js` (criado; substitui v006_access_logs.js)
- `apps/backend/scripts/migrations/v006_access_logs.js` (removido)

## Arquivos nao alterados

- `v006b_sicoob_gateway.js`
- Documentacao historica em outros arquivos `modulos/` (referencias antigas permanecem como registro historico)

## Observacoes

- Nenhuma migration foi executada nesta correcao.
- Provedores que ja tinham v006 aplicada como access_logs (se existir registro manual) precisarao de reconciliacao separada antes de rodar v036 — verificar `schema_migrations` por slug.
