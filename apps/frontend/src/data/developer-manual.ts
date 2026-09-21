export const DEVELOPER_MANUAL = `# Provix — Manual do Desenvolvedor

**Versao:** v1.0.0-beta  
**Data:** 08/06/2026  
**Empresa:** NOC Tecnologia Inteligente  
**Repositorio:** \`/var/www/html/provix\` (dev) · \`/var/www/provix\` (producao)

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
| ORM | TypeORM (synchronize: false) | — |
| Servidor web | Apache2 (reverse proxy) | — |
| Processo | PM2 | — |
| SO | Debian 13 | — |

**Portas:**
- Backend: \`:3001\`
- Frontend: \`:3000\`
- Apache: \`:80\` → proxy para 3000/3001

---

## 3. ARQUITETURA MULTI-TENANT

\`\`\`
provix_core                    ← schema central
  providers                    ← cadastro de provedores
  schema_migration_versions    ← controle de versoes
  schema_migrations            ← versoes aplicadas por provedor

provix_isp_bflink              ← schema do provedor bflink
provix_isp_{slug}              ← schema de qualquer provedor
\`\`\`

**Regras:**
- providerSlug sempre vem do JWT via @ProviderSlug()
- synchronize: false no TypeORM — nunca alterar schema automaticamente
- Nunca usar DROP sem confirmacao explicita
- IDs: INT UNSIGNED AUTO_INCREMENT em todas as tabelas

---

## 4. MAPA ESTRUTURAL DO FLUXO

\`\`\`
PROVIX SAAS
├── SUPER ADMIN
│   ├── Provedores (ativar, suspender, cancelar)
│   ├── Planos SaaS
│   ├── Migrations versionadas
│   └── Configuracoes
│
├── PORTAL DO PROVEDOR
│   ├── Clientes e Contratos
│   ├── Financeiro (Efi/Asaas/Interno/Carne)
│   ├── Rede (Mikrotik/OLT GPON)
│   ├── Ocorrencias e OS
│   ├── Relatorios
│   └── Configuracoes
│
└── CENTRAL DO CLIENTE
    └── /{slug}/central/
        ├── Login CPF/CNPJ + senha
        ├── Faturas e pagamentos
        └── Chamados
\`\`\`

---

## 5. BANCO DE DADOS — TABELAS POR SCHEMA ISP

| Tabela | Descricao |
|--------|-----------|
| clients | Cadastro de clientes |
| contracts | Contratos dos clientes |
| service_plans | Planos de servico |
| invoices | Faturas de cobranca |
| pops | Pontos de presenca |
| nas | Equipamentos Mikrotik |
| isp_users | Usuarios do sistema |
| occurrences | Ocorrencias de atendimento |
| occurrence_service_orders | Ordens de servico |
| pppoe_sessions | Sessoes PPPoE |
| pppoe_auth_logs | Logs de autenticacao PPPoE |
| gateway_configs | Configuracoes Efi/Asaas |
| internal_billing_config | Configuracao PIX proprio |
| company_settings | Logo e dados da empresa |
| client_documents | Documentos dos clientes |
| client_notes | Anotacoes dos clientes |
| activity_logs | Historico de atividades |
| olts | Cadastro de OLTs |
| olt_templates | Templates de provisionamento |
| contract_onus | ONUs por contrato |
| authorized_onus | ONUs autorizadas |
| saved_reports | Relatorios salvos |

---

## 6. MIGRATIONS VERSIONADAS

| Versao | Descricao | Status |
|--------|-----------|--------|
| v001 | Schema base completo | Liberado |
| v002 | Modulo OLT | Liberado |
| v003 | Modulo Relatorios | Liberado |
| v004 | Colunas Junho/2026 + authorized_onus | Em teste |

**Regra obrigatoria:** toda nova versao deve ser testada em pelo menos um provedor (status \`success\` em \`schema_migrations\`) antes de ser liberada para os demais via Super Admin → Migrations. O bflink e o ambiente de teste padrao, mas nao e obrigatorio — qualquer provedor com \`success\` habilita a liberacao.

---

## 7. DEPLOY

\`\`\`bash
# No servidor de desenvolvimento (srv-dev) — edicao direta via SSH
cd /var/www/provix
./deploy.sh all        # backend + frontend
./deploy.sh backend    # so backend
./deploy.sh frontend   # so frontend

# Producao (VPS-APP) — somente apos validacao
ssh root@187.77.237.188
cd /var/www/provix
git pull origin main
./deploy.sh all
\`\`\`

**Regras criticas:**
- Build SEMPRE no servidor, nunca local
- Frontend: rm -rf .next antes do build
- NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api (nunca IP direto nem HTTP)
- Apos deploy frontend: limpar cache (Ctrl+Shift+R)

---

## 8. VARIAVEIS DE AMBIENTE

**Backend (apps/backend/.env):**
\`\`\`
DB_HOST=localhost
DB_PORT=3306
DB_USER=provix
DB_PASS=(consulte o arquivo .env do backend — nunca documentado aqui)
DB_NAME=provix_core
JWT_SECRET=...
\`\`\`

**Frontend (apps/frontend/.env.local):**
\`\`\`
NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api
NEXT_PUBLIC_APP_VERSION=1.0.0-beta
\`\`\`

---

## 9. BUGS ENCONTRADOS E RESOLVIDOS (Jun/2026)

| Bug | Causa | Solucao |
|-----|-------|---------|
| PIX invoiceId.replace error | ID era INT, metodo esperava string | String(invoiceId) em pix-emv.util.ts |
| Imprimir Carne gerava faturas novas | Botao chamava endpoint de geracao | Endpoint GET .../carne/print separado |
| NAS vazio no relatorio | nas_id nao salvo no contrato | Campo obrigatorio + COALESCE na query |
| Historico sem usuario e IP | userId nao passado nos endpoints | Passado userId, userName, ipAddress |
| Gateway ausente em contratos antigos | Campo nao existia antes | enrichGateway() automatico |
| PPPoE 500 nome duplicado | secret with same name exists | Tratado como erro 400 |
| Central do Cliente Invalid Date | Data sem timezone | fmtDate() corrigido |
| Build corrompido Next.js 500 | Copia parcial de arquivos | rm -rf .next + rebuild |
| PDF OS Unknown column p.name | Query errada | Corrigido para p.company_name |
| IDs UUID nos contratos | Schema criado com CHAR(36) | Schema recriado com INT AUTO_INCREMENT |

---

## 10. CONTATOS E ACESSOS

| Item | Valor |
|------|-------|
| Dev (srv-dev) | 170.233.123.26 |
| Producao (VPS-APP) | 187.77.237.188 (vps-app-provix) |
| Sistema | https://app.provixisp.com.br |
| Banco producao | 187.77.238.94 (VPS-BANCO) |
| PM2 | pm2 list / pm2 logs |

---

*Provix v1.0.0-beta — Manual do Desenvolvedor — NOC Tecnologia Inteligente*
`;
