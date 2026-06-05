# Relatório da sessão — correções, módulos e deploy (Jun/2026)

**Projeto:** Provix  
**Ambiente dev:** `/var/www/html/provix`  
**Ambiente produção:** `45.169.83.155` → `/var/www/provix`  
**Data do relatório:** 04/06/2026  
**Stack:** NestJS (`:3001`), Next.js (`:3000`), Apache (`:80` → proxy), MariaDB, PM2  

---

## Sumário

1. [Infraestrutura e backend base](#1-infraestrutura-e-backend-base)
2. [Frontend — rotas e navegação](#2-frontend--rotas-e-navegação)
3. [Módulo suspensão PPPoE](#3-módulo-suspensão-pppoe)
4. [Badge SUSPENSO e logs PPPoE](#4-badge-suspenso-e-logs-pppoe)
5. [Módulo Ocorrências + Ordem de Serviço](#5-módulo-ocorrências--ordem-de-serviço)
6. [Impressão da OS (PDF / HTML)](#6-impressão-da-os-pdf--html)
7. [Problemas de deploy e operação](#7-problemas-de-deploy-e-operação)
8. [Indisponibilidade do sistema (não carregava)](#8-indisponibilidade-do-sistema-não-carregava)
9. [Centralização da página de impressão](#9-centralização-da-página-de-impressão)
10. [Arquivos principais alterados](#10-arquivos-principais-alterados)
11. [Comandos de deploy recomendados](#11-comandos-de-deploy-recomendados)
12. [Checklist pós-deploy](#12-checklist-pós-deploy)

---

## 1. Infraestrutura e backend base

### Problema: `Cannot find module './common/paths'`

O backend em produção falhava ao subir porque `dist/common/paths.js` não existia após o build.

### Correção

- Criado `apps/backend/src/common/paths.ts` com utilitários de caminho do projeto.
- Script auxiliar: `apps/backend/scripts/ensure-paths-module.sh` (garantir o módulo no build).

### Status

Corrigido e validado após deploy com `npm run build` + `pm2 restart provix-backend`.

---

## 2. Frontend — rotas e navegação

### Problema: `/suporte` retornava 404

O menu do admin apontava para uma rota que não existia no Next.js.

### Correção

- Criada página placeholder: `apps/frontend/src/app/(admin)/suporte/page.tsx`
- Links para Clientes e orientação de uso das OS por contrato.

### Status

Rota incluída no build de produção (34 páginas, rota `/suporte` listada).

---

## 3. Módulo suspensão PPPoE

Documentação detalhada: [`modulo-suspensao-pppoe.md`](./modulo-suspensao-pppoe.md)

### Implementado

| Área | Descrição |
|------|-----------|
| **Mikrotik** | `ensureBlockingPool`, `ensureSuspendedProfile`, `changePppoeProfile`, `terminateSession` |
| **Contratos** | `suspendContract` / `reactivateContract` — altera profile para `suspenso`, **não** muda o plano no sistema |
| **API** | `POST /api/isp/nas/:id/sync-profiles` |
| **Banco** | Campo `service_plans.mikrotik_profile` + script `migrate-mikrotik-profile.js` |
| **Frontend** | Modal suspender, sync perfis no NAS, campo profile Mikrotik em `ServicePlanForm` |

### Ajustes posteriores

- `applyMikrotik` deixa de falhar silenciosamente; erros retornam ao usuário.
- Logs de suspensão/reativação em `pppoe_sessions` (`recordSuspensionSession` / `recordReactivationSession`).

---

## 4. Badge SUSPENSO e logs PPPoE

### Frontend

- `ContractTechnicalTab.tsx`: badge laranja (`#F97316`) quando `contract_status === 'suspended'`.
- Aba do contrato renomeada para **Informações Técnicas** em `clientes/[id]/contratos/[contractId]/page.tsx`.

### Backend

- Registro de sessões/eventos ao suspender e reativar contrato.

---

## 5. Módulo Ocorrências + Ordem de Serviço

Documentação do módulo: [`modulo-ocorrencias.md`](./modulo-ocorrencias.md)

### Banco de dados

**Script:** `apps/backend/scripts/migrate-occurrences.js`

| Tabela | Função |
|--------|--------|
| `occurrences` | Atendimento vinculado ao contrato (`contract_id` CHAR(36)) |
| `occurrence_service_orders` | OS de campo (separada da `service_orders` legada de instalação) |

### Backend (`apps/backend/src/isp/occurrences/`)

- Rotas de ocorrências: `/api/isp/contracts/:contractId/occurrences`
- Rotas de OS: `/api/isp/occurrences/:occurrenceId/service-orders`
- `OccurrencesModule` registrado em `app.module.ts`

### Frontend

| Arquivo | Função |
|---------|--------|
| `ContractOccurrencesTab.tsx` | Aba **Ocorrências** no contrato |
| `occurrences-api.ts` | Cliente HTTP das APIs |
| `OccurrenceStatusBadge.tsx` | Badge de status |
| `ServiceOrderPrint.ts` | Geração HTML para impressão |

### Bug corrigido na UI

O modal **"+ Abrir OS"** só aparecia na listagem de ocorrências. Modais foram extraídos para renderizar também na **tela de detalhe** da ocorrência.

---

## 6. Impressão da OS (PDF / HTML)

### Problema: HTTP 500 em `GET .../service-orders/:id/pdf`

**Log em produção:**

```text
Unknown column 'p.name' in 'SELECT'
```

A query em `occurrence-service-orders.service.ts` usava `p.name`, mas em `provix_core.providers` o campo correto é **`company_name`**.

### Correção

```sql
p.company_name AS provider_name,
p.trade_name AS provider_trade_name,
-- demais campos: cnpj, phone, whatsapp, email, logo_url
```

Arquivo: `apps/backend/src/isp/occurrences/occurrence-service-orders.service.ts` → método `getOsDataForPdf`.

> **Nota:** O endpoint `/pdf` retorna JSON com dados para impressão; o PDF visual é montado no frontend via `openServiceOrderPrint()`.

### Evolução do layout (`ServiceOrderPrint.ts`)

| Versão | Melhoria |
|--------|----------|
| Inicial | Tabelas simples, cabeçalho básico |
| v2 | Seções com faixa azul, grid de campos, checklist em 2 colunas, tabela de equipamentos |
| v2.1 | **6 linhas pautadas** em Observação do técnico e do cliente |
| v3 | **Página centralizada** (`flex` + `.page` + estilos inline), comentário `provix-os-print v3` |

---

## 7. Problemas de deploy e operação

### Erro frequente: `scp` com caminho errado

| Contexto | Caminho usado (errado) | Caminho correto |
|----------|------------------------|-----------------|
| Dentro do servidor (`root@provix`) | `/var/www/html/provix/...` | `/var/www/provix/...` (origem no servidor) ou enviar **do PC dev** |
| No PC dev | — | `/var/www/html/provix/...` → `root@45.169.83.155:/var/www/provix/...` |

**Regra:** deploy de código novo = `scp` **do ambiente de desenvolvimento**, depois `npm run build` **no servidor**.

### Erro: copiar `.tsx` sem rebuild

Copiar apenas arquivos fonte e dar `pm2 restart` **sem** `npm run build` deixa o `.next` desatualizado → erros como `clientModules` undefined e páginas 500.

**Sempre após alterar frontend:**

```bash
cd /var/www/provix/apps/frontend
rm -rf .next
npm run build
pm2 restart provix-frontend
```

### Placeholder `...` no exemplo de comando

O usuário executou literalmente `scp .../src/...`, que não é um caminho válido. Usar caminhos completos de arquivos reais.

---

## 8. Indisponibilidade do sistema (não carregava)

### Sintomas

- `GET /clientes`, `/dashboard` → 500
- Erro no PM2 frontend: `Cannot read properties of undefined (reading 'clientModules')`
- Apache: `Connection refused` na porta 3000 durante restarts
- PDF da OS ainda 500 (versão antiga do backend em alguns momentos)

### Causas identificadas

1. Build do Next.js **corrompido/incompleto** após cópia parcial de arquivos.
2. Frontend reiniciando várias vezes (PM2 restarts elevados).
3. `NEXT_PUBLIC_API_URL` apontando para `http://45.169.83.155:3001/api` em vez do proxy Apache.

### Correções aplicadas

1. Sincronização dos arquivos do frontend (ocorrências, `ServiceOrderPrint`, `suporte`).
2. `rm -rf .next` + `npm run build` + `pm2 restart provix-frontend`.
3. Atualização do `.env.local` em produção:

   ```env
   NEXT_PUBLIC_API_URL=http://45.169.83.155/api
   ```

   (rebuild obrigatório — variável `NEXT_PUBLIC_*` é embutida no build)

4. Rebuild e restart do backend com `company_name` na query do PDF.

### Apache (produção)

| Proxy | Destino |
|-------|---------|
| `/api` | `http://127.0.0.1:3001/api` |
| `/` | `http://127.0.0.1:3000/` |

Acesso recomendado: **http://45.169.83.155** (porta 80), não `:3000` diretamente.

---

## 9. Centralização da página de impressão

### Problema

Na janela `about:blank` da impressão, o documento ficava **colado à esquerda** com muito espaço em branco à direita.

### Causa raiz (confirmada)

O HTML exibido ainda era da **versão antiga** (cache do navegador):

- `body { max-width: 210mm; padding: 12mm 14mm; }` sem wrapper `.page`
- Chunk JS antigo: `page-9f2943bf4e2c6139.js`
- Servidor já servia chunk novo: `page-b5f9d4aa080944d2.js` com `provix-os-print v3`

### Solução técnica (v3)

```css
body {
  display: flex;
  justify-content: center;
  ...
}
.page {
  width: 190mm;
  margin: 0 auto;
  ...
}
```

+ estilos **inline** em `<body>` e `<div class="page">` para reforço.

### Solução operacional (validada pelo usuário)

**Limpar cache do navegador principal** (ou Ctrl+Shift+R / aba anônima) após cada deploy do frontend.

Como verificar se carregou a versão nova — no código-fonte da aba de impressão:

- Comentário: `<!-- provix-os-print v3 centralizado -->`
- Elemento: `<div class="page" ...>`

---

## 10. Arquivos principais alterados

### Backend

```
apps/backend/src/common/paths.ts
apps/backend/scripts/ensure-paths-module.sh
apps/backend/scripts/migrate-occurrences.js
apps/backend/scripts/migrate-mikrotik-profile.js
apps/backend/src/isp/occurrences/
apps/backend/src/isp/contracts/contracts.service.ts
apps/backend/src/isp/mikrotik/mikrotik.service.ts
apps/backend/src/isp/pppoe/pppoe.service.ts
apps/backend/src/app.module.ts
```

### Frontend

```
apps/frontend/src/app/(admin)/suporte/page.tsx
apps/frontend/src/components/contracts/ContractOccurrencesTab.tsx
apps/frontend/src/components/contracts/ServiceOrderPrint.ts
apps/frontend/src/components/contracts/OccurrenceStatusBadge.tsx
apps/frontend/src/lib/occurrences-api.ts
apps/frontend/src/components/contracts/ContractTechnicalTab.tsx
apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx
```

### Documentação

```
modulos/modulo-suspensao-pppoe.md
modulos/modulo-ocorrencias.md
modulos/relatorio-sessao-correcoes-jun-2026.md  (este arquivo)
```

---

## 11. Comandos de deploy recomendados

### Do PC de desenvolvimento (`luiznoc@...`, pasta `/var/www/html/provix`)

**Frontend (ocorrências + impressão OS):**

```bash
scp /var/www/html/provix/apps/frontend/src/components/contracts/ContractOccurrencesTab.tsx \
    /var/www/html/provix/apps/frontend/src/components/contracts/ServiceOrderPrint.ts \
    /var/www/html/provix/apps/frontend/src/components/contracts/OccurrenceStatusBadge.tsx \
    root@45.169.83.155:/var/www/provix/apps/frontend/src/components/contracts/

scp /var/www/html/provix/apps/frontend/src/lib/occurrences-api.ts \
    root@45.169.83.155:/var/www/provix/apps/frontend/src/lib/

scp /var/www/html/provix/apps/frontend/src/app/\(admin\)/suporte/page.tsx \
    root@45.169.83.155:/var/www/provix/apps/frontend/src/app/\(admin\)/suporte/

ssh root@45.169.83.155 "cd /var/www/provix/apps/frontend && rm -rf .next && npm run build && pm2 restart provix-frontend"
```

**Backend (PDF / ocorrências):**

```bash
scp /var/www/html/provix/apps/backend/src/isp/occurrences/occurrence-service-orders.service.ts \
    root@45.169.83.155:/var/www/provix/apps/backend/src/isp/occurrences/

ssh root@45.169.83.155 "cd /var/www/provix/apps/backend && npm run build && pm2 restart provix-backend"
```

**Migrations (se ainda não executadas no servidor):**

```bash
ssh root@45.169.83.155 "cd /var/www/provix/apps/backend && node scripts/migrate-occurrences.js"
ssh root@45.169.83.155 "cd /var/www/provix/apps/backend && node scripts/migrate-mikrotik-profile.js"
```

### Verificação rápida no servidor

```bash
pm2 list
pm2 logs provix-backend --err --lines 10
pm2 logs provix-frontend --err --lines 10
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1/login
```

---

## 12. Checklist pós-deploy

- [ ] `pm2 list` — `provix-backend` e `provix-frontend` **online**
- [ ] Login em http://45.169.83.155
- [ ] **Ctrl+Shift+R** ou limpar cache do site
- [ ] Abrir contrato → aba Ocorrências → criar/visualizar OS
- [ ] **Imprimir PDF** — código-fonte contém `provix-os-print v3` e `<div class="page">`
- [ ] Endpoint PDF sem 500: `GET /api/isp/occurrences/:id/service-orders/:id/pdf`
- [ ] Rota `/suporte` abre (não 404)
- [ ] Se alterou `.env.local`: rebuild do frontend obrigatório

---

## Cronologia resumida da sessão

| Ordem | Tema | Resultado |
|-------|------|-----------|
| 1 | `paths.ts` ausente no backend | Corrigido |
| 2 | Rota `/suporte` | Página criada |
| 3 | Suspensão PPPoE + perfil `suspenso` | Implementado |
| 4 | Ocorrências + OS | Módulo completo |
| 5 | PDF OS 500 (`p.name`) | `company_name` |
| 6 | Layout impressão OS | Seções, pauta 6 linhas |
| 7 | Sistema fora / 500 Next | Rebuild limpo + API via `/api` |
| 8 | OS à esquerda | Centralização v3 + **cache navegador** |

---

## Deploy automatizado (pós-sessão)

- Script: `/var/www/provix/deploy.sh` (`backend` | `frontend` | `all`)
- Documentação: [`../CONTEXTO.md`](../CONTEXTO.md)
- Apache anti-cache: `infra/apache/provix.conf` → `/etc/apache2/sites-enabled/provix.conf`

---

## Referências

- [Módulo Ocorrências](./modulo-ocorrencias.md)
- [Módulo Suspensão PPPoE](./modulo-suspensao-pppoe.md)
- [Módulo PPPoE / aba técnica](./modulo-pppoe-tech.md)

---

*Relatório gerado para registro interno do projeto Provix — sessão de correções e evolução de junho/2026.*
