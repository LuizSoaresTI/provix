# Provix — Manual do Desenvolvedor

**Versao:** v1.0.0-beta  
**Data:** 08/06/2026  
**Empresa:** NOC Tecnologia Inteligente  
**Repositorio:** `/var/www/html/provix` (dev) · `/var/www/provix` (producao)

Documentacao complementar: `REGRAS.md`, `CONTEXTO.md`, `modulos/*.md`

---

## 1. VISAO GERAL DO PROJETO

O Provix e uma plataforma SaaS multi-tenant para gestao de provedores de internet (ISPs) no Brasil. Cada provedor tem seu proprio schema de banco de dados isolado, acessivel via painel web.

**Modelo de negocio:**
- NOC Tecnologia Inteligente opera a plataforma
- Provedores assinam o Provix como SaaS
- Cada provedor gerencia seus proprios clientes, contratos e financeiro

---

## 2. STACK TECNOLOGICA

| Camada | Tecnologia | Versao |
|--------|-----------|--------|
| Backend | NestJS + TypeScript | v10 |
| Frontend | Next.js + Tailwind CSS | v14 |
| Banco de dados | MariaDB | v11.8 |
| ORM | TypeORM (`synchronize: false`) | — |
| Servidor web | Apache2 (reverse proxy) | — |
| Processo | PM2 | — |
| SO | Debian 13 | — |

**Portas:**
- Backend: `:3001`
- Frontend: `:3000`
- Apache: `:80` → proxy para 3000/3001

---

## 3. ARQUITETURA MULTI-TENANT

```
provix_core                    ← schema central
  providers                    ← cadastro de provedores
  schema_migration_versions    ← controle de versoes
  schema_migrations            ← versoes aplicadas por provedor

provix_isp_bflink              ← schema do provedor bflink
provix_isp_superget            ← schema do provedor superget
provix_isp_{slug}              ← schema de qualquer provedor
```

**Regras:**
- `providerSlug` sempre vem do JWT via `@ProviderSlug()`
- `synchronize: false` no TypeORM — nunca alterar schema automaticamente
- Nunca usar DROP sem confirmacao explicita
- IDs: `INT UNSIGNED AUTO_INCREMENT` em todas as tabelas
- Soft delete: `active = 0` ou `status = cancelled` — nunca `DELETE FROM` em clientes, usuarios ou contratos

---

## 4. MAPA ESTRUTURAL DO FLUXO

```
┌─────────────────────────────────────────────────────────────────┐
│                        PROVIX SAAS                              │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────┐    ┌─────────────────────────────────────┐   │
│  │  SUPER ADMIN │    │         PORTAL DO PROVEDOR           │   │
│  │              │    │                                      │   │
│  │ - Provedores │    │  ┌──────────┐  ┌──────────────────┐ │   │
│  │ - Planos SaaS│    │  │ Clientes │  │    Financeiro     │ │   │
│  │ - Migrations │    │  │ Contratos│  │ Efi/Asaas/Interno│ │   │
│  │ - Financeiro │    │  │ PPPoE    │  │ Carne/Boleto/PIX  │ │   │
│  └──────────────┘    │  └──────────┘  └──────────────────┘ │   │
│                      │                                      │   │
│                      │  ┌──────────┐  ┌──────────────────┐ │   │
│                      │  │   Rede   │  │    Relatorios     │ │   │
│                      │  │ Mikrotik │  │ Financeiro        │ │   │
│                      │  │ OLT GPON │  │ Contratos         │ │   │
│                      │  │ Acesso   │  │ Atendimento       │ │   │
│                      │  │ Remoto   │  │ Tecnico / FTTH    │ │   │
│                      │  └──────────┘  └──────────────────┘ │   │
│                      │                                      │   │
│                      │  ┌──────────┐  ┌──────────────────┐ │   │
│                      │  │Ocorrencias│  │  Configuracoes   │ │   │
│                      │  │OS Tecnica│  │ Planos/Gateway   │ │   │
│                      │  └──────────┘  │ Usuarios/OLTs    │ │   │
│                      └────────────────┴──────────────────┘ │   │
├─────────────────────────────────────────────────────────────────┤
│                   CENTRAL DO CLIENTE                            │
│         /{slug}/central/  — Portal do cliente final            │
│         Login CPF/CNPJ + senha · Faturas · Chamados            │
└─────────────────────────────────────────────────────────────────┘
```

**Fluxo de autenticacao:**
```
Usuario → Login → JWT gerado
  - super_admin: acessa /super-admin/* e painel provedor
  - admin/operator/financial/technician: acessa painel do provedor
  - portal (cliente final): acessa /{slug}/central/*
```

**Fluxo de pagamento:**
```
Operador gera cobranca → Gateway (Efi/Asaas/Interno)
  → Cliente paga PIX/Boleto
  → Webhook HTTPS → Baixa automatica (Efi/Asaas)
  → Ou baixa manual pelo operador (Interno)
```

**Fluxo PPPoE:**
```
Contrato ativado → API Mikrotik RouterOS
  → Cria/habilita usuario PPPoE
  → Profile conforme plano de servico
  → Inadimplencia → Profile suspenso
  → Pagamento → Reativacao → Profile original
```

**Fluxo OLT:**
```
Operador → Aba FTTx/ONU → Buscar ONU
  → Backend SSH → display ont autofind all
  → Lista ONUs → Seleciona → Modal provisionamento
  → Template de script → Executa na OLT
  → Registra em authorized_onus
```

**Fluxo Carne:**
```
Ativacao contrato (gateway internal) ou botao Gerar Carne
  → Preview com proporcional
  → Gera N faturas + PIX
  → Imprimir Carne (com capa) usa faturas existentes — nao gera de novo
```

**Fluxo Troca de Plano:**
```
Contrato ativo → Trocar Plano → Preview
  → Opcional: cancelar faturas pendentes e gerar novas com proporcional
  → Atualiza plano + profile PPPoE no Mikrotik
```

---

## 5. BANCO DE DADOS — TABELAS POR SCHEMA ISP

| Tabela | Descricao |
|--------|-----------|
| `clients` | Cadastro de clientes |
| `contracts` | Contratos dos clientes |
| `service_plans` | Planos de servico |
| `invoices` | Faturas de cobranca |
| `pops` | Pontos de presenca |
| `nas` | Equipamentos Mikrotik |
| `isp_users` | Usuarios do sistema |
| `occurrences` | Ocorrencias de atendimento |
| `occurrence_service_orders` | Ordens de servico |
| `pppoe_sessions` | Sessoes PPPoE |
| `pppoe_auth_logs` | Logs de autenticacao PPPoE |
| `gateway_configs` | Configuracoes Efi/Asaas |
| `internal_billing_config` | Configuracao PIX proprio |
| `company_settings` | Logo e dados da empresa |
| `client_documents` | Documentos dos clientes |
| `client_notes` | Anotacoes dos clientes |
| `activity_logs` | Historico de atividades |
| `olts` | Cadastro de OLTs |
| `olt_templates` | Templates de provisionamento |
| `contract_onus` | ONUs por contrato |
| `authorized_onus` | ONUs autorizadas |
| `saved_reports` | Relatorios salvos |

**Colunas importantes em `contracts` (jun/2026):**
`gateway`, `payment_type`, `portal_password_hash`, `device_type`, `device_access_port`, `mikrotik_synced`, `mikrotik_sync_error`

---

## 6. MIGRATIONS VERSIONADAS

| Versao | Descricao | Status |
|--------|-----------|--------|
| v001 | Schema base completo | Liberado |
| v002 | Modulo OLT (olts, olt_templates, contract_onus, authorized_onus) | Liberado |
| v003 | Modulo Relatorios (pppoe_auth_logs, saved_reports) | Liberado |
| v004 | Colunas junho/2026 (gateway, portal, device, paid_by, etc.) | Em teste |

**Scripts:** `apps/backend/scripts/migrations/v00N_*.js`

**Uso:**
```bash
cd apps/backend
node scripts/migrations/v004_junho_2026.js --slug=bflink
node scripts/migrations/v004_junho_2026.js --all
```

**Regra obrigatoria:** toda nova versao deve ser testada no **bflink** antes de ser liberada para os demais provedores via painel **Super Admin → Migrations**.

Detalhes: `modulos/modulo-migrations-versionadas.md`

---

## 7. DEPLOY

```bash
# Servidor de desenvolvimento (srv-dev) — edicao direta via SSH
cd /var/www/provix
./deploy.sh all        # backend + frontend
./deploy.sh backend    # so backend
./deploy.sh frontend   # so frontend

# Producao (app-k3s) — somente apos validacao
ssh app-k3s
cd /root/provix
git pull --ff-only origin main
# Build, import e rollout: ver CONTEXTO.md
```

**Regras criticas:**
- Build SEMPRE no servidor, nunca local
- Frontend: `rm -rf .next` antes do build (o `deploy.sh` ja faz isso)
- `NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api` (nunca porta 3001, nunca IP)
- Apos deploy frontend: limpar cache (Ctrl+Shift+R)
- Arquivos `modulos/*.md` ficam apenas no ambiente dev

---

## 8. VARIAVEIS DE AMBIENTE

**Backend (`apps/backend/.env`):**
```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=provix
DB_PASS=...
DB_NAME=provix_core
JWT_SECRET=...
```

**Frontend (`apps/frontend/.env.local`):**
```env
NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api
NEXT_PUBLIC_APP_VERSION=1.0.0-beta
```

---

## 9. BUGS ENCONTRADOS E RESOLVIDOS (Jun/2026)

| Bug | Causa | Solucao |
|-----|-------|---------|
| PIX `invoiceId.replace is not a function` | ID era INT, metodo esperava string | `String(invoiceId)` em pix-emv.util.ts |
| Imprimir Carne gerava faturas de novo | Botao chamava endpoint de geracao | Endpoint `GET .../carne/print` separado |
| NAS vazio no relatorio de ativacoes | `nas_id` nao salvo no contrato | Campo obrigatorio + COALESCE na query |
| Historico sem usuario e IP | `userId` nao passado nos endpoints | Passado `userId`, `userName`, `ipAddress` |
| Gateway ausente em contratos antigos | Campo nao existia antes | `enrichGateway()` automatico |
| PPPoE 500 — nome duplicado no Mikrotik | `secret with same name exists` | Tratado como erro 400 |
| Central do Cliente `Invalid Date` | Data `YYYY-MM-DD` sem timezone | `fmtDate()` corrigido em portal-utils.ts |
| Build corrompido / Next.js 500 | Copia parcial de arquivos | `rm -rf .next` + rebuild |
| PDF OS `Unknown column p.name` | Query errada | Corrigido para `p.company_name` |
| IDs UUID nos contratos | Schema criado com CHAR(36) | Schema recriado com INT AUTO_INCREMENT |
| Dropdown pesquisa cobria sidebar | Posicionamento para baixo | Abre para a direita sobre o conteudo |

---

## 10. ESTRUTURA DE ARQUIVOS

```
/var/www/provix/
├── apps/
│   ├── backend/
│   │   ├── src/
│   │   │   ├── auth/
│   │   │   ├── isp/
│   │   │   │   ├── clients/
│   │   │   │   ├── contracts/
│   │   │   │   ├── financial/
│   │   │   │   ├── gateways/
│   │   │   │   ├── network/
│   │   │   │   ├── olt/
│   │   │   │   ├── reports/
│   │   │   │   └── occurrences/
│   │   │   ├── portal/
│   │   │   └── super-admin/
│   │   └── scripts/
│   │       └── migrations/
│   └── frontend/
│       ├── src/
│       │   ├── app/
│       │   │   ├── (admin)/          ← painel provedor + super-admin
│       │   │   ├── [slug]/central/   ← portal do cliente
│       │   │   └── login/
│       │   ├── components/
│       │   └── lib/
│       └── public/
│           └── logo-noc.svg
├── modulos/                          ← documentacao local (nao sobe pro servidor)
├── REGRAS.md
├── CONTEXTO.md
├── MANUAL-DESENVOLVEDOR.md
└── deploy.sh
```

---

## 11. ENDPOINTS PRINCIPAIS (referencia rapida)

| Area | Exemplo |
|------|---------|
| Auth | `POST /api/auth/login` |
| Clientes | `GET /api/isp/clients` |
| Contratos | `GET /api/isp/contracts/:id` |
| Carne | `GET/POST /api/isp/contracts/:id/carne/*` |
| Troca plano | `GET/POST /api/isp/contracts/:id/change-plan/*` |
| Busca global | `GET /api/isp/search?q=` |
| Portal | `POST /api/portal/:slug/auth/login` |
| Migrations | `GET /api/super-admin/migrations` |

---

## 12. CONTATOS E ACESSOS

| Item | Valor |
|------|-------|
| Dev (srv-dev) | `170.233.123.26` |
| Producao (app-k3s) | `2.25.197.150`, codigo em `/root/provix` |
| Repositorio | https://github.com/LuizSoaresTI/provix |
| Sistema | `https://app.provixisp.com.br` |
| Banco da aplicacao | `10.10.10.1`, porta `4006` |
| Schema central | `provix_core` |
| PM2 | `pm2 list` / `pm2 logs provix-backend` / `pm2 logs provix-frontend` |

---

## 13. MODULOS DOCUMENTADOS

| Modulo | Arquivo |
|--------|---------|
| Carnê | `modulos/modulo-carne.md` |
| Central do Cliente | `modulos/modulo-central-cliente.md` |
| OLT | `modulos/modulo-olt.md` |
| Relatorios | `modulos/modulo-relatorios.md` |
| Troca de Plano | `modulos/modulo-troca-plano.md` |
| Pesquisa Global | `modulos/modulo-pesquisa-global-sidebar.md` |
| Migrations | `modulos/modulo-migrations-versionadas.md` |
| Relatorio sessao Jun/2026 | `modulos/relatorio-sessao-jun-2026-completo.md` |

---

*Provix v1.0.0-beta — Manual do Desenvolvedor — NOC Tecnologia Inteligente*
