# Modulo Relatorios

Modulo de relatorios do provedor com filtro de periodo, visualizacao na tela, exportacao PDF/Excel e historico de relatorios gerados.

## Menu lateral

- **Relatorios** abaixo de Financeiro, com submenus:
  - Financeiro: Boletos Recebidos, Cancelados, Baixados
  - Contratos: Ativacoes, Cancelamentos
  - Atendimento: Ocorrencias, Ordens de Servico
  - Tecnico: Logs PPPoE, Conectados por NAS, IP Fixo
  - FTTH: ONU, ONU Sinal
- **Estoque** — item desabilitado com badge "Em breve"

## Banco de dados

### Tabelas por schema `provix_isp_{slug}`

- `pppoe_auth_logs` — logs de autenticacao PPPoE (coleta Mikrotik em modulo futuro)
- `saved_reports` — relatorios gerados com filtros JSON

### Migrations

- `apps/backend/scripts/migrate-module-reports.js` — script legado
- `apps/backend/scripts/migrations/v003_modulo_relatorios.js` — migration versionada

```bash
cd apps/backend
node scripts/migrations/v003_modulo_relatorios.js --slug=bflink
node scripts/migrations/v003_modulo_relatorios.js --all
```

## Backend

- `apps/backend/src/isp/reports/reports.module.ts`
- `apps/backend/src/isp/reports/reports.controller.ts`
- `apps/backend/src/isp/reports/reports.service.ts`

Logs PPPoE: se `pppoe_auth_logs` estiver vazio, usa dados de `pppoe_sessions` como fallback.

## Frontend

- `apps/frontend/src/app/(admin)/relatorios/page.tsx` — visao geral + salvos
- `apps/frontend/src/app/(admin)/relatorios/[category]/[report]/page.tsx` — relatorio dinamico
- `apps/frontend/src/components/reports/ReportView.tsx` — layout padrao
- `apps/frontend/src/lib/report-config.ts` — definicoes e menu
- `apps/frontend/src/lib/reports-api.ts`
- `apps/frontend/src/lib/report-export.ts` — Excel via xlsx

Exportacao PDF: `react-to-print`. Exportacao Excel: `xlsx`.

Relatorio Logs PPPoE inclui cabecalho formal para impressao (oficio policial).

## Endpoints

| Metodo | Rota |
|--------|------|
| GET | `/api/isp/reports/financeiro/boletos-recebidos?start=&end=` |
| GET | `/api/isp/reports/financeiro/boletos-cancelados?start=&end=` |
| GET | `/api/isp/reports/financeiro/boletos-baixados?start=&end=` |
| GET | `/api/isp/reports/contratos/ativacoes?start=&end=` |
| GET | `/api/isp/reports/contratos/cancelamentos?start=&end=` |
| GET | `/api/isp/reports/atendimento/ocorrencias?start=&end=` |
| GET | `/api/isp/reports/atendimento/os?start=&end=` |
| GET | `/api/isp/reports/tecnico/logs-autenticacao?start=&end=&nas_id=` |
| GET | `/api/isp/reports/tecnico/clientes-conectados?nas_id=` |
| GET | `/api/isp/reports/tecnico/ip-fixo` |
| GET | `/api/isp/reports/ftth/onu?olt_id=` |
| GET | `/api/isp/reports/ftth/onu-sinal?olt_id=` |
| GET | `/api/isp/reports/saved?type=` |

## Observacoes

- Relatorios com periodo salvam registro em `saved_reports` ao gerar
- Relatorios em tempo real (conectados, IP fixo, ONU) nao salvam historico
- ONU Sinal exibe badge de qualidade: Otimo/Bom/Regular/Ruim
- Apos validar v003 no bflink, liberar em Super Admin > Migrations
