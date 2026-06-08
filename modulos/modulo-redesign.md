# Modulo Redesign — Abas Coloridas + Tema Claro/Escuro

## O que foi implementado

Redesign visual global do Provix mantendo identidade da marca (vermelho `#DC2626`, laranja `#F97316`). Toggle claro/escuro preservado via `next-themes`.

### Sistema de design (CSS global)

Arquivo: `apps/frontend/src/app/globals.css`

- Variaveis CSS para tema claro e escuro (page-bg, sidebar, topbar, cards, tabelas, badges)
- Classes reutilizaveis:
  - `.provix-tab-bar`, `.provix-tab-active`, `.provix-tab-inactive`
  - `.provix-page-header`, `.provix-avatar`
  - `.provix-card`, `.provix-card-title`, `.provix-data-row`, `.provix-label`, `.provix-value`
  - `.provix-table-wrap`, `.provix-table`
  - `.btn-primary`, `.btn-secondary-orange`, `.btn-neutral`
  - `.provix-badge-*` (success, warning, orange, danger, neutral)
  - `.sidebar-item`, `.provix-topbar`

### Componentes novos

| Arquivo | Funcao |
|---------|--------|
| `components/ui/TabBar.tsx` | Abas laranja com icone Lucide |
| `components/ui/PageHeader.tsx` | Cabecalho de pagina com avatar vermelho |

### Componentes atualizados

| Arquivo | Mudanca |
|---------|---------|
| `components/ui/StatusBadge.tsx` | Badges com classes globais e suporte dark |
| `components/clients/ClientStatusBadge.tsx` | Delega para StatusBadge |
| `components/ui/MetricCard.tsx` | Usa provix-card |
| `components/layout/ProviderSidebar.tsx` | Sidebar clara/escura com item ativo laranja |
| `components/layout/TopBar.tsx` | Topbar com variaveis de tema |
| `app/(admin)/layout.tsx` | Fundo via `--page-bg` |

### Telas prioritarias

1. `/clientes/[id]` — abas com icones, cabecalho, cards de dados, tabela de contratos
2. `/clientes/[id]/contratos/[contractId]` — abas Servico / Informacoes Tecnicas
3. `ContractTechnicalTab.tsx` — sub-abas Conexao, Logs, FTTx/ONU com icones
4. `/clientes` — listagem com tabela e botoes redesenhados
5. `/dashboard` — MetricCards e botoes

### Icones das abas (Lucide)

| Aba | Icone |
|-----|-------|
| Dados | User |
| Contratos | FileText |
| Financeiro | DollarSign |
| Ocorrencias | AlertCircle |
| Documentos | Paperclip |
| Anotacoes | StickyNote |
| Historico | History |
| FTTx/ONU | Wifi |
| Conexao | Activity |
| Logs | History |

## Deploy

```bash
cd /var/www/html/provix
tar -czf provix-redesign.tar.gz \
  apps/frontend/src/app/globals.css \
  apps/frontend/src/app/\(admin\)/layout.tsx \
  apps/frontend/src/components/ui \
  apps/frontend/src/components/layout/ProviderSidebar.tsx \
  apps/frontend/src/components/layout/TopBar.tsx \
  apps/frontend/src/components/clients/ClientStatusBadge.tsx \
  apps/frontend/src/components/dashboard/ProviderDashboard.tsx \
  apps/frontend/src/components/contracts/ContractTechnicalTab.tsx \
  apps/frontend/src/app/\(admin\)/clientes

scp provix-redesign.tar.gz root@45.169.83.155:/var/www/provix/
ssh root@45.169.83.155
cd /var/www/provix && tar -xzf provix-redesign.tar.gz && rm provix-redesign.tar.gz
./deploy.sh frontend
```

## Observacoes

- Links e emails usam cor padrao do texto (nao laranja)
- Logica de negocio nao alterada — apenas estilos
- Demais telas herdam badges, botoes e variaveis ao usar classes globais
- Toggle tema continua em TopBar (Sol/Lua)
- Sidebar sempre preta (`#0a0a0a`) em tema claro e escuro

---

## Redesign Dashboard (05/06/2026)

### Backend

| Endpoint | Descricao |
|----------|-----------|
| `GET /api/isp/dashboard/metrics` | Metricas consolidadas (clientes, contratos, faturas, receita, ocorrencias) |
| `GET /api/isp/dashboard/activity?limit=5` | Ultimos registros de `activity_logs` |
| `GET /api/isp/dashboard/recent-clients?limit=5` | Ultimos clientes com plano |

Arquivos:
- `apps/backend/src/isp/isp-stats/dashboard.controller.ts`
- `apps/backend/src/isp/isp-stats/isp-stats.service.ts` — metodos `getDashboardMetrics`, `getDashboardActivity`, `getRecentClients`
- `apps/backend/src/isp/isp-stats/isp-stats.module.ts`

### Frontend

| Arquivo | Funcao |
|---------|--------|
| `components/dashboard/DashboardMetricCard.tsx` | Card de metrica com barra colorida no topo |
| `components/dashboard/ProviderDashboard.tsx` | Dashboard completo redesenhado |
| `lib/dashboard-utils.ts` | Data formatada, tempo relativo, estilo de atividade |
| `lib/isp-api.ts` | Funcoes API dashboard |

Layout:
- Cabecalho: boas-vindas + data + botoes Novo Cliente / Novo Contrato
- Linha 1: 4 cards (Total Clientes, Ativos, Contratos, Receita do Mes)
- Linha 2: 3 cards (Pendentes, Vencidas, Ocorrencias)
- Linha 3: Ultimos Clientes + Atividade Recente

CSS adicional em `globals.css`: `.provix-metric-card`, `.provix-panel`, `.provix-list-row`, `.provix-avatar-sm`

### Deploy dashboard

```bash
cd /var/www/html/provix
tar -czf provix-dashboard-redesign.tar.gz \
  apps/backend/src/isp/isp-stats \
  apps/frontend/src/app/globals.css \
  apps/frontend/src/components/dashboard \
  apps/frontend/src/lib/dashboard-utils.ts \
  apps/frontend/src/lib/isp-api.ts

scp provix-dashboard-redesign.tar.gz root@45.169.83.155:/var/www/provix/
ssh root@45.169.83.155
cd /var/www/provix && tar -xzf provix-dashboard-redesign.tar.gz && rm provix-dashboard-redesign.tar.gz
./deploy.sh all
```
