# Modulo 67 — Importacao MK-Auth via tela Super Admin

## Descricao

Expoe a logica ja validada do modulo 66 (CLI `scripts/mkauth-import/`) via API REST e tela no Super Admin, sem duplicar parser, mapper ou import-service.

Fluxo: upload do `.maz` -> extracao automatica -> previa por provedor -> revisao de planos suspeitos -> commit.

## O que foi implementado

### Backend

- Modulo NestJS `super-admin/mkauth-import/`
- `POST /super-admin/mkauth-import/upload` — multipart `.maz` (ate 100MB), extrai com `bunzip2 | tar` em `/tmp/mkauth-import/{uuid}/`, retorna `importId`
- `POST /super-admin/mkauth-import/:importId/preview?slug=` — chama `runPreview()` do script existente, salva previa em disco, retorna JSON sanitizado (sem CPF/senhas)
- `POST /super-admin/mkauth-import/:importId/commit` — body `{ slug, aprovarPlanos?, forcar? }`, carrega previa salva e chama `runCommit()`
- Limpeza de diretorios temporarios com mais de 24h no upload
- Todos os endpoints restritos a `super_admin` via `@Roles('super_admin')`

### Ajustes minimos no modulo 66 (reaproveitamento)

- `import-service.js`: `savePreviewToFile`, `loadPreviewFromFile`, `sanitizePreviewForApi`, `previewData` em `runCommit`
- `parser.js`: `resolveSqlRoot()` exportado para localizar pasta SQL apos extracao

### Frontend

- Pagina `/super-admin/mkauth-import` — provedor, upload com progresso, previa, checkboxes de planos, commit, resultado
- Link "Importar MK-Auth" no `SuperAdminSidebar` apos Provedores
- `provedores/novo` aceita `?return=/super-admin/mkauth-import` para voltar com slug pre-selecionado

## Arquivos criados

- `apps/backend/src/super-admin/mkauth-import/mkauth-import.module.ts`
- `apps/backend/src/super-admin/mkauth-import/mkauth-import.controller.ts`
- `apps/backend/src/super-admin/mkauth-import/mkauth-import.service.ts`
- `apps/backend/src/super-admin/mkauth-import/dto/commit-mkauth-import.dto.ts`
- `apps/frontend/src/lib/mkauth-import-api.ts`
- `apps/frontend/src/app/(admin)/super-admin/mkauth-import/page.tsx`
- `modulos/modulo-67-importacao-mkauth-tela-superadmin.md`

## Arquivos modificados

- `apps/backend/src/app.module.ts` — importa `MkauthImportModule`
- `apps/backend/scripts/mkauth-import/import-service.js` — funcoes para API
- `apps/backend/scripts/mkauth-import/parser.js` — `resolveSqlRoot` exportado
- `apps/frontend/src/components/layout/SuperAdminSidebar.tsx` — link menu
- `apps/frontend/src/app/(admin)/provedores/novo/page.tsx` — parametro `return`

## Endpoints

| Metodo | Rota | Auth |
|--------|------|------|
| POST | `/super-admin/mkauth-import/upload` | super_admin |
| POST | `/super-admin/mkauth-import/:importId/preview?slug=` | super_admin |
| POST | `/super-admin/mkauth-import/:importId/commit` | super_admin |

## Observacoes

- A logica de negocio permanece em `scripts/mkauth-import/` — o service NestJS apenas orquestra upload/extracao e delega ao JS existente via `require()`
- Previa deve ser gerada antes do commit (arquivo `preview-{slug}.json` no diretorio do importId)
- Testes robustos: usar `test-fixtures-robust/` empacotado em `.maz` com provedor `mkauth-import-test`

## Validacao (VPS-APP, 28/06/2026)

- Build backend e frontend: OK
- Deploy `./deploy.sh all`: HTTP 200
- `POST upload` com admin de provedor: **403 Forbidden**
- `POST upload` super_admin + fixtures robustos: importId OK, 7 arquivos SQL
- `POST preview` slug `mkauth-import-test`: counts batem com modulo 66 (3 clientes, 2 planos importaveis, 1 revisao ALUGUEL_CASA, 1 sem NAS, 1 parse_error)
- `POST commit` com `aprovarPlanos: [ALUGUEL_CASA], forcar: true`: inserted pops=2, nas=2, service_plans=3, clients=3, contracts=3, invoices=3
- `run-robust-validation.js --skip-commit`: 5 cenarios OK
