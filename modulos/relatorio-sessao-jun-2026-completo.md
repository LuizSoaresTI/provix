# Relatorio completo da sessao — Provix (Jun/2026)

**Projeto:** Provix  
**Ambiente dev:** `/var/www/html/provix`  
**Ambiente producao:** `45.169.83.155` → `/var/www/provix`  
**Periodo coberto:** inicio de junho a 08/06/2026  
**Stack:** NestJS (`:3001`), Next.js 14 (`:3000`), Apache (`:80` → proxy), MariaDB, PM2  

---

## Sumario executivo

Junho/2026 concentrou evolucao estrutural do Provix (migrations versionadas, IDs INT, modulos OLT, Relatorios, Central do Cliente, Carne de Pagamento) e uma serie de correcoes operacionais em producao (PIX, NAS, historico de usuario, impressao de carnê). Todos os deploys seguiram o fluxo oficial: SCP do dev → `./deploy.sh` no servidor.

**Ultimo deploy desta sessao:** 08/06/2026 — correcao "Imprimir Carne sem gerar faturas de novo" (`./deploy.sh all`, HTTP 200 confirmado).

---

## Indice

1. [Infraestrutura e banco de dados](#1-infraestrutura-e-banco-de-dados)
2. [Modulos novos implementados](#2-modulos-novos-implementados)
3. [Correcoes e bugs resolvidos](#3-correcoes-e-bugs-resolvidos)
4. [Melhorias de interface](#4-melhorias-de-interface)
5. [Deploy e operacao](#5-deploy-e-operacao)
6. [Endpoints criados (resumo)](#6-endpoints-criados-resumo)
7. [Arquivos principais](#7-arquivos-principais)
8. [Cronologia](#8-cronologia)
9. [Checklist de validacao](#9-checklist-de-validacao)
10. [Referencias](#10-referencias)

---

## 1. Infraestrutura e banco de dados

### 1.1 Migrations versionadas

- Controle central em `provix_core.schema_migrations`
- Biblioteca compartilhada em `apps/backend/scripts/migrations/lib/`
- Versoes: v001 (schema base INT), v002 (OLT), v003 (relatorios)
- Painel super-admin: `/super-admin/migrations`
- Doc: [`modulo-migrations-versionadas.md`](./modulo-migrations-versionadas.md)

### 1.2 Migracao UUID → INT AUTO_INCREMENT

- Schema `provix_isp_bflink` recriado com IDs sequenciais (1, 2, 3...)
- Script de emergencia: `recreate-schema-int-ids.js`
- Backend ajustado para `insertId` em clients, contracts, invoices, service_plans
- Doc: [`correcao-int-auto-increment.md`](./correcao-int-auto-increment.md)

### 1.3 Migrations pontuais executadas

| Script | Descricao |
|--------|-----------|
| `migrate-contract-gateway.js` | Colunas `gateway` e `payment_type` em contracts |
| `migrate-portal-password.js` | `portal_password_hash` em contracts |
| `migrate-device-access.js` | `device_type`, `device_access_port` em contracts |
| `migrate-module-olt.js` / v002 | Tabelas OLT, templates, contract_onus |
| `migrate-module-reports.js` / v003 | pppoe_auth_logs, saved_reports |
| `migrate-occurrences.js` | occurrences, occurrence_service_orders |
| `migrate-mikrotik-profile.js` | mikrotik_profile em service_plans |
| `migrate-authorized-onus.js` | authorized_onus |

### 1.4 Backend base

- Criado `apps/backend/src/common/paths.ts` (erro `Cannot find module './common/paths'`)
- Script auxiliar `ensure-paths-module.sh`

---

## 2. Modulos novos implementados

### 2.1 Central do Cliente (Portal)

Portal separado para o cliente final em `/{slug}/central/`.

| Area | Implementacao |
|------|---------------|
| Auth | JWT tipo `portal` (CPF/CNPJ + senha do contrato) |
| Paginas | Login, Dashboard, Contratos, Faturas, Chamados |
| Operador | Campo senha da central na aba Servico do contrato |
| Visual | Header preto, sidebar preta, responsivo mobile |

**Atualizacoes posteriores (Jun/2026):**
- Listagem de contratos com login/senha PPPoE (`GET /api/portal/:slug/contracts`)
- Dashboard com cards por contrato e faturas de todos os contratos
- Correcao `Invalid Date` em datas (`fmtDate` em `portal-utils.ts`)

Doc: [`modulo-central-cliente.md`](./modulo-central-cliente.md)

### 2.2 Carne de Pagamento com Proporcional

- `CarneService` com calculo proporcional da 1a parcela
- Modal ao ativar contrato (gateway internal / payment_type carne)
- Botao manual na aba Financeiro
- Capa (`CarneCover`) + impressao completa (`carne-print.ts`)
- Endpoints: `GET .../carne/preview`, `POST .../carne/generate`

**Correcao 08/06/2026:** fluxo "Imprimir Carne (com capa)" separado da geracao — nao cria faturas de novo.

- Novo endpoint: `GET .../carne/print`
- Botoes distintos: **Gerar Carne** vs **Imprimir Carne (com capa)**

Docs: [`modulo-carne.md`](./modulo-carne.md), [`correcao-imprimir-carne-sem-gerar.md`](./correcao-imprimir-carne-sem-gerar.md)

### 2.3 Modulo OLT (GPON Huawei)

- CRUD OLTs, templates, provisionamento SSH
- ONU por contrato, autofind, status
- ONUs autorizadas (registro historico)
- Frontend: `/configuracoes/olts`, templates, aba autorizadas

Doc: [`modulo-olt.md`](./modulo-olt.md)

### 2.4 Modulo Relatorios

- Menu lateral com categorias (Financeiro, Contratos, Atendimento, Tecnico, FTTH)
- Filtro de periodo, visualizacao, export PDF/Excel
- Historico em `saved_reports`
- Resolucao de NAS via `contract-nas-name.sql.ts` nos relatorios de ativacoes

Doc: [`modulo-relatorios.md`](./modulo-relatorios.md)

### 2.5 Acesso Remoto ao Equipamento

- NAT temporario no Mikrotik para acessar ONT/roteador do cliente
- Campos `device_type` e `device_access_port` no contrato
- Modal na aba Informacoes Tecnicas

Doc: [`modulo-acesso-remoto.md`](./modulo-acesso-remoto.md)

### 2.6 PPPoE — Ativacao, Reativacao e Credenciais

- Ativacao `inactive → active` com sync Mikrotik (nao bloqueia se offline)
- Reativacao de contrato cancelado (`POST .../reactivate`)
- Troca login/senha PPPoE (`PATCH .../pppoe-credentials`)
- Componente `ContractPppoeCredentials` na aba Servico

Doc: [`modulo-05-atualizacao-pppoe-reativacao.md`](./modulo-05-atualizacao-pppoe-reativacao.md)

### 2.7 Suspensao PPPoE

- Profile `suspenso` no Mikrotik sem alterar plano no sistema
- `suspendContract` / `reactivateContract`
- Badge laranja SUSPENSO na aba tecnica
- Sync de perfis no NAS

Doc: [`modulo-suspensao-pppoe.md`](./modulo-suspensao-pppoe.md)

### 2.8 Ocorrencias + Ordem de Servico

- Tabelas `occurrences` e `occurrence_service_orders`
- Aba Ocorrencias no contrato
- Impressao HTML da OS (`ServiceOrderPrint.ts`, versao v3 centralizada)
- Correcao PDF 500: `p.name` → `p.company_name`

Doc: [`modulo-ocorrencias.md`](./modulo-ocorrencias.md)

### 2.9 Outros modulos e evolucoes

| Modulo | Resumo |
|--------|--------|
| Dashboard provedor | Metricas, atividade recente com nome do usuario |
| Cliente editar completo | Endereco, telefone, WhatsApp, nascimento |
| Gateway no contrato | Select de portador, `payment_type` boleto/carne |
| Login / logo NOC | Identidade visual no login |
| Rodape NOC | Footer padrao no admin |
| Planos SaaS editar | Edicao de planos do provedor |
| Senha aleatoria provedor | Geracao de credenciais admin |

---

## 3. Correcoes e bugs resolvidos

### 3.1 PIX — invoiceId.replace / id.slice (08/06/2026)

| Camada | Erro | Correcao |
|--------|------|----------|
| Backend | `invoiceId.replace is not a function` | `String(invoiceId)` em `pix-emv.util.ts` e controller |
| Frontend | `D.id.slice is not a function` | Helper `shortId()` em `ClientBillingTab.tsx` |

Doc: [`correcao-pix-invoice-id-tipo.md`](./correcao-pix-invoice-id-tipo.md)

### 3.2 Imprimir Carne gerava faturas de novo (08/06/2026)

- Botao "Imprimir Carne (com capa)" abria o modal de geracao
- **Solucao:** endpoint `GET .../carne/print` + impressao direta das faturas existentes
- Deploy em producao concluido nesta sessao

Doc: [`correcao-imprimir-carne-sem-gerar.md`](./correcao-imprimir-carne-sem-gerar.md)

### 3.3 NAS vazio no contrato e relatorio (07/06/2026)

- Contrato ativo sem `nas_id` (criado em `/contratos/novo` sem POP/NAS)
- **Solucao:** `contract-nas-name.sql.ts` com COALESCE (contrato → POP → sessao PPPoE)
- POP/NAS obrigatorios em `/contratos/novo` e `/clientes/novo`
- `persistResolvedNas` ao sincronizar Mikrotik

Doc: [`correcao-nas-contrato-relatorio.md`](./correcao-nas-contrato-relatorio.md)

### 3.4 Historico — usuario e IP (05/06/2026)

- Fatura gerada aparecia como "Sistema" sem IP
- **Solucao:** passar `userId`, `userName` e `ipAddress` nos endpoints de geracao e baixa

Doc: [`correcao-historico-usuario-ip-jun-2026.md`](./correcao-historico-usuario-ip-jun-2026.md)

### 3.5 Gateway ausente em contratos antigos

- `enrichGateway()` resolve via ultima fatura ou gateway unico do provedor
- Persiste automaticamente ao abrir ficha do contrato

Doc: [`correcao-formulario-cliente-gateway.md`](./correcao-formulario-cliente-gateway.md)

### 3.6 PPPoE credentials 500

- Mikrotik: `secret with the same name already exists`
- Tratado como erro 400 em `mikrotik.service.ts` (nao 500)

### 3.7 Central do Cliente — Invalid Date

- Campo Ativacao exibia `Invalid Date` em contratos
- `fmtDate()` corrigido para aceitar `YYYY-MM-DD` sem timezone

Arquivo: `apps/frontend/src/lib/portal-utils.ts`

### 3.8 Sistema fora do ar / Next.js 500 (inicio Jun)

- Build `.next` corrompido apos copia parcial de arquivos
- `NEXT_PUBLIC_API_URL` apontando para `:3001` em vez de `/api`
- **Solucao:** `rm -rf .next`, rebuild, `.env.local` corrigido

Doc: [`relatorio-sessao-correcoes-jun-2026.md`](./relatorio-sessao-correcoes-jun-2026.md) (secao 7 e 8)

### 3.9 Impressao OS colada a esquerda

- Cache do navegador servia chunk antigo
- Layout v3 com `.page` centralizado + estilos inline
- Requer Ctrl+Shift+R apos deploy frontend

### 3.10 PDF OS — Unknown column 'p.name'

- Query usava `p.name`; correto: `p.company_name` em `provix_core.providers`

---

## 4. Melhorias de interface

| Tela | Melhoria |
|------|----------|
| `/clientes/[id]` | Coluna **ID** na tabela de contratos |
| Aba Financeiro | Filtro contrato no formato `id - login` (ex.: `1 - luiznoc`) |
| Aba Financeiro | Botoes separados Gerar Carne / Imprimir Carne |
| Contrato | Aba renomeada para **Informacoes Tecnicas** |
| Contrato | Badge SUSPENSO laranja (#F97316) |
| `/suporte` | Pagina placeholder criada (antes 404) |
| Dashboard | Atividade recente exibe usuario que executou acao |
| Portal | Cards por contrato, coluna Contrato no historico de faturas |
| Admin geral | PageHeader, TabBar, MetricCard, Footer, NocBrandLogo |

---

## 5. Deploy e operacao

### Fluxo padrao

```bash
# No dev — enviar arquivos
scp /var/www/html/provix/apps/... root@45.169.83.155:/var/www/provix/apps/...

# No servidor
ssh root@45.169.83.155
cd /var/www/provix
./deploy.sh all    # ou backend | frontend
```

### Regras criticas

- Build **sempre no servidor**, nunca local
- Frontend: `rm -rf .next` antes do build
- `NEXT_PUBLIC_API_URL=http://45.169.83.155/api` (via Apache, nao porta 3001)
- Apos deploy frontend: limpar cache do navegador (Ctrl+Shift+R)
- Arquivos `.md` em `modulos/` ficam apenas no ambiente dev

### Ultimo deploy registrado (08/06/2026)

| Item | Status |
|------|--------|
| Arquivos SCP | carne.service.ts, contracts.controller.ts, api.ts, ClientBillingTab.tsx |
| Comando | `./deploy.sh all` |
| Backend PM2 | online |
| Frontend PM2 | online |
| Verificacao | `http://45.169.83.155/login` → HTTP 200 |

### Apache (producao)

| Proxy | Destino |
|-------|---------|
| `/api` | `http://127.0.0.1:3001/api` |
| `/` | `http://127.0.0.1:3000/` |

---

## 6. Endpoints criados (resumo)

### Portal

| Metodo | Rota |
|--------|------|
| GET | `/api/portal/:slug/info` |
| POST | `/api/portal/:slug/auth/login` |
| GET | `/api/portal/:slug/dashboard` |
| GET | `/api/portal/:slug/contracts` |
| GET/POST | `/api/portal/:slug/tickets` |
| GET | `/api/portal/:slug/invoices/:id/receipt` |
| POST | `/api/isp/contracts/:id/portal-password` |

### Carne

| Metodo | Rota |
|--------|------|
| GET | `/api/isp/contracts/:contractId/carne/preview?months=` |
| POST | `/api/isp/contracts/:contractId/carne/generate` |
| GET | `/api/isp/contracts/:contractId/carne/print` |

### Contratos / PPPoE

| Metodo | Rota |
|--------|------|
| POST | `/api/isp/contracts/:id/reactivate` |
| PATCH | `/api/isp/contracts/:id/pppoe-credentials` |
| GET | `/api/isp/gateways/configured` |

### OLT

| Metodo | Rota |
|--------|------|
| CRUD | `/api/isp/olts`, `/api/isp/olt-templates` |
| POST | `/api/isp/contracts/:id/onu/provision` |
| GET | `/api/isp/contracts/:id/onu/status` |

### Relatorios

| Metodo | Rota |
|--------|------|
| GET | `/api/isp/reports/:category/:report` |
| GET/POST | `/api/isp/reports/saved` |

### Acesso remoto

| Metodo | Rota |
|--------|------|
| POST | `/api/isp/contracts/:id/remote-access` |

### Migrations (super-admin)

| Metodo | Rota |
|--------|------|
| GET | `/api/super-admin/migrations` |
| POST | `/api/super-admin/migrations/run` |

---

## 7. Arquivos principais

### Backend (criados ou muito alterados)

```
apps/backend/src/portal/
apps/backend/src/isp/financial/carne.service.ts
apps/backend/src/isp/financial/financial.module.ts
apps/backend/src/isp/olt/
apps/backend/src/isp/reports/
apps/backend/src/isp/network/remote-access/
apps/backend/src/isp/common/contract-nas-name.sql.ts
apps/backend/src/isp/gateways/internal/pix-emv.util.ts
apps/backend/src/isp/occurrences/
apps/backend/src/super-admin/migrations/
apps/backend/scripts/migrations/
```

### Frontend (criados ou muito alterados)

```
apps/frontend/src/app/[slug]/central/
apps/frontend/src/components/portal/
apps/frontend/src/components/clients/CarneModal.tsx
apps/frontend/src/components/clients/CarneCover.tsx
apps/frontend/src/components/clients/ClientBillingTab.tsx
apps/frontend/src/components/contracts/ContractPppoeCredentials.tsx
apps/frontend/src/components/contracts/ContractPortalPassword.tsx
apps/frontend/src/components/contracts/RemoteAccessModal.tsx
apps/frontend/src/components/olt/
apps/frontend/src/components/reports/
apps/frontend/src/lib/carne-print.ts
apps/frontend/src/lib/portal-api.ts
apps/frontend/src/lib/portal-utils.ts
apps/frontend/src/lib/olt-api.ts
apps/frontend/src/lib/reports-api.ts
```

### Documentacao gerada em modulos/

```
modulo-central-cliente.md
modulo-carne.md
correcao-imprimir-carne-sem-gerar.md
correcao-pix-invoice-id-tipo.md
correcao-nas-contrato-relatorio.md
correcao-historico-usuario-ip-jun-2026.md
correcao-formulario-cliente-gateway.md
correcao-int-auto-increment.md
modulo-05-atualizacao-pppoe-reativacao.md
modulo-migrations-versionadas.md
modulo-olt.md
modulo-relatorios.md
modulo-acesso-remoto.md
modulo-dashboard-atividade-usuario.md
modulo-cliente-editar-completo.md
relatorio-sessao-correcoes-jun-2026.md
relatorio-sessao-jun-2026-completo.md  (este arquivo)
```

---

## 8. Cronologia

| Data | Tema | Resultado |
|------|------|-----------|
| Inicio Jun | paths.ts ausente, /suporte 404 | Corrigido |
| Inicio Jun | Suspensao PPPoE + Ocorrencias + OS | Implementado |
| Inicio Jun | PDF OS 500, layout impressao | Corrigido (company_name, v3) |
| Inicio Jun | Sistema 500 / build corrompido | Rebuild + API via /api |
| 05/06 | UUID → INT AUTO_INCREMENT | bflink recriado |
| 05/06 | Historico usuario/IP faturas | Corrigido |
| 06/06 | Cliente editar completo | Formulario alinhado ao novo |
| 07/06 | NAS contrato/relatorio, acesso remoto | COALESCE + POP/NAS obrigatorio |
| 07/06 | Gateway no contrato | migrate + enrichGateway |
| 08/06 | Central do Cliente + contratos | Portal completo |
| 08/06 | Carne proporcional | Modulo completo |
| 08/06 | PPPoE reativacao + credenciais | Endpoints + UI |
| 08/06 | PIX invoiceId tipo | Backend + frontend |
| 08/06 | Imprimir Carne sem gerar de novo | Endpoint print + deploy |

---

## 9. Checklist de validacao

### Admin

- [ ] Login em http://45.169.83.155 (Ctrl+Shift+R)
- [ ] Cliente → aba Financeiro → Gerar PIX (sem erro 500)
- [ ] Gerar Carne (modal) cria faturas
- [ ] Imprimir Carne (com capa) **nao** cria faturas novas
- [ ] Filtro contrato exibe `id - login`
- [ ] Contrato → Ativar / Suspender / Reativar PPPoE
- [ ] Relatorio Ativacoes exibe NAS
- [ ] OLT provisionamento e templates

### Central do Cliente

- [ ] `/{slug}/central/login` com CPF + senha do contrato
- [ ] Dashboard com cards por contrato
- [ ] Pagina Contratos com datas corretas (sem Invalid Date)
- [ ] Faturas e chamados funcionando

### Infra

- [ ] `pm2 list` — backend e frontend online
- [ ] Migrations aplicadas nos provedores ativos
- [ ] `NEXT_PUBLIC_API_URL` via Apache `/api`

---

## 10. Referencias

| Documento | Conteudo |
|-----------|----------|
| [modulo-central-cliente.md](./modulo-central-cliente.md) | Portal do cliente |
| [modulo-carne.md](./modulo-carne.md) | Carne com proporcional |
| [correcao-imprimir-carne-sem-gerar.md](./correcao-imprimir-carne-sem-gerar.md) | Impressao sem gerar |
| [correcao-pix-invoice-id-tipo.md](./correcao-pix-invoice-id-tipo.md) | Erro PIX |
| [correcao-nas-contrato-relatorio.md](./correcao-nas-contrato-relatorio.md) | NAS no relatorio |
| [modulo-olt.md](./modulo-olt.md) | Integracao OLT |
| [modulo-relatorios.md](./modulo-relatorios.md) | Relatorios |
| [modulo-05-atualizacao-pppoe-reativacao.md](./modulo-05-atualizacao-pppoe-reativacao.md) | PPPoE |
| [relatorio-sessao-correcoes-jun-2026.md](./relatorio-sessao-correcoes-jun-2026.md) | Sessao inicial Jun (deploy/OS) |
| [REGRAS.md](../REGRAS.md) | Regras do projeto |
| [CONTEXTO.md](../CONTEXTO.md) | Arquitetura e stack |

---

*Relatorio gerado para registro interno do projeto Provix — consolidacao completa da sessao de junho/2026.*
