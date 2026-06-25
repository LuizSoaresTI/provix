# Modulo 57 — Sincronizacao periodica PPPoE Sessions (Mikrotik)

**Data:** 25/06/2026  
**Status:** Concluido  
**Ambiente:** VPS-APP `187.77.237.188`

---

## Descricao

Job agendado a cada **5 minutos** que reconcilia a tabela `pppoe_sessions` com o estado real das sessoes PPPoE ativas no Mikrotik (`/ppp/active/print`), para o card do dashboard (modulo 56) e o relatorio "Clientes Conectados por NAS" refletirem dados atualizados sem depender de acao manual na aba Tecnico.

O modulo 56 **nao foi alterado** — continua lendo `pppoe_sessions` com `disconnected_at IS NULL`.

---

## Problema anterior

`pppoe_sessions` so era atualizada de forma reativa:

- Aba Tecnico do contrato (`getActiveSession`)
- Sync manual de logs
- Suspensao / reativacao de contrato

O dashboard e o relatorio mostravam numeros defasados em relacao ao Mikrotik.

---

## Solucao

### Scheduler dedicado no modulo existente

Novo servico `PppoeSessionsSchedulerService` em `apps/backend/src/isp/scheduler/`, seguindo o padrao de `BillingSchedulerService`:

- `@Cron('*/5 * * * *')` — a cada 5 minutos
- Loop em provedores `active` / `trial` em `provix_core.providers`
- Para cada NAS `is_active = 1` e `type = 'mikrotik_api'`
- `try/catch` por NAS — falha de VPN/conexao nao interrompe os demais

### Reconciliacao (`PppoeService.reconcileNasSessions`)

1. Uma chamada `listActivePppoeSessions()` no Mikrotik (novo metodo)
2. Contratos `status = 'active'` do NAS com `pppoe_username` preenchido
3. Sessoes abertas no banco para esses contratos

| Situacao | Acao |
|----------|------|
| Login no Mikrotik, sem sessao aberta no banco | `upsertActiveSession()` (INSERT) |
| Login no Mikrotik, sessao aberta no banco | `upsertActiveSession()` (UPDATE bytes/IP) |
| Sessao aberta no banco, login ausente no Mikrotik | `disconnected_at = NOW()` |

---

## Arquivos

### Criados

| Arquivo | Descricao |
|---------|-----------|
| `apps/backend/src/isp/scheduler/pppoe-sessions-scheduler.service.ts` | Job `@Cron` + `runSync()` manual |

### Modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/isp/nas/mikrotik.service.ts` | Novo `listActivePppoeSessions()` (sem alterar metodos existentes) |
| `apps/backend/src/isp/pppoe/pppoe.service.ts` | `reconcileNasSessions()`, `syncAllNasSessionsForProvider()`, `closeOpenSession()` |
| `apps/backend/src/isp/scheduler/scheduler.module.ts` | Registro do novo scheduler + import `PppoeModule` |

### Nao alterados

- `isp-stats.service.ts` / `GET /isp/dashboard/nas-connections` (modulo 56)
- `NasConnectionsWidget.tsx`
- `reports.service.ts` / relatorio clientes-conectados
- `upsertActiveSession()` (assinatura e logica interna preservadas)

---

## Metodos novos

### MikrotikService.listActivePppoeSessions

Uma conexao por NAS, `/ppp/active/print`, `closeApi` no `finally`.

### PppoeService.syncAllNasSessionsForProvider(slug)

Processa todos os NAS Mikrotik ativos do provedor com isolamento de erro por NAS.

### PppoeSessionsSchedulerService.runSync(trigger)

Permite execucao manual sem aguardar o cron (testes).

---

## Logs

Logger NestJS (`PppoeSessionsSchedulerService`):

- Sucesso por NAS: contagens mikrotik / abertas / atualizadas / fechadas
- Erro por NAS: mensagem sem credenciais
- Erro por provedor: nao interrompe outros provedores

---

## Deploy

```bash
rsync -az --exclude node_modules --exclude dist --exclude .env \
  apps/backend/ root@187.77.237.188:/var/www/provix/apps/backend/

ssh root@187.77.237.188 "cd /var/www/provix && ./deploy.sh backend"
```

---

## Teste manual

```bash
cd /var/www/provix/apps/backend
node -e "
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('./dist/app.module');
(async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error','warn','log'] });
  const { PppoeSessionsSchedulerService } = require('./dist/isp/scheduler/pppoe-sessions-scheduler.service');
  await app.get(PppoeSessionsSchedulerService).runSync('manual-test');
  await app.close();
})();
"
```

---

## Observacoes

- Contratos **suspensos** nao entram na reconciliacao (apenas `status = 'active'`).
- Sessoes de clientes ativos em outros NAS nao sao afetadas.
- Reconexao PPPoE do assinante nao e necessaria para o job — ele atualiza o banco a partir do Mikrotik.

---

*Provix — Modulo 57 — 25/06/2026*
