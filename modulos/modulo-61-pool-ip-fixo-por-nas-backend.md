# Modulo 61 — Pool de IP fixo por NAS (backend)

**Data:** 26/06/2026  
**Status:** Concluido (prompt 1 de 2 — somente backend)  
**Ambiente:** VPS-APP `187.77.237.188`

---

## Descricao

Pool de IP fixo configuravel por NAS (`fixed_ip_range_start` / `fixed_ip_range_end`), calculo de IPs livres com padrao "primeiro livre" (reaproveitado de `allocateTunnelIp` do modulo VPN), atribuicao via endpoint dedicado com validacao, sincronizacao Mikrotik via `remote-address` no PPP secret, e liberacao do IP no cancelamento do contrato.

Suspensao **mantem** reserva do IP (`active` + `suspended` contam como em uso).

---

## Tarefa 1 — Migration v031

Colunas em `nas`:

- `fixed_ip_range_start` VARCHAR(15) NULL
- `fixed_ip_range_end` VARCHAR(15) NULL

```bash
node apps/backend/scripts/migrations/v031_nas_fixed_ip_pool.js --slug=bflink
node apps/backend/scripts/migrations/v031_nas_fixed_ip_pool.js --slug=superget
```

---

## Tarefa 2 — Calculo de IPs disponiveis

**Arquivo dedicado:** `apps/backend/src/isp/nas/fixed-ip-pool.util.ts`  
Justificativa: funcoes puras de conversao IP e scan reutilizaveis, separadas do CRUD de NAS (mesmo padrao de `ipToInt`/`intToIp` em `vpn.service.ts`).

**Metodos em `nas.service.ts`:**

- `getUsedFixedIpsOnNas()` — contratos `active`/`suspended` com `ip_address` no NAS
- `getIpPoolSummary()` — faixa + totais
- `getAvailableIps()` — lista livres
- `assertIpAvailableOnNas()` — validacao para atribuicao

| Metodo | Rota |
|--------|------|
| GET | `/api/isp/nas/:id/ip-pool` |
| GET | `/api/isp/nas/:id/ip-pool/available` |

`UpdateNasDto` aceita `fixedIpRangeStart` / `fixedIpRangeEnd` para configurar faixa.

---

## Tarefa 3 — syncPppoeSecret + remote-address

Parametro opcional `remoteAddress?: string` em `syncPppoeSecret` e `createPppoeSecret`:

- `undefined` — nao altera `remote-address` (comportamento legado)
- string nao vazia — `=remote-address={ip}`
- string vazia `''` — `=remote-address=` (limpa no Mikrotik)

Chamadas atualizadas via `syncPppoeSecretForContract()` em:

- `create()` — `undefined`
- `syncMikrotik()` — `contract.ip_address` se preenchido
- `activateFromInactive()` — idem + `terminateSession` preservado

---

## Tarefa 4 — PATCH fixed-ip

`PATCH /api/isp/contracts/:id/fixed-ip`  
Body: `{ "ip_address": "192.0.2.10" }` ou `{ "ip_address": null }`

Validacoes ao atribuir:

- Contrato com `nas_id`
- IP dentro da faixa do NAS
- IP nao em uso por outro contrato `active`/`suspended` no mesmo NAS

Se contrato `active`: re-sincroniza Mikrotik apos persistir.  
**Nao altera** `update()` generico.

---

## Tarefa 5 — Cancelamento

Em `updateStatus()` quando `status === 'cancelled'`: `ip_address = NULL` antes da remocao de ONU. Mikrotik nao e alterado (consistente com comportamento anterior).

---

## Arquivos

### Criados

- `apps/backend/scripts/migrations/v031_nas_fixed_ip_pool.js`
- `apps/backend/src/isp/nas/fixed-ip-pool.util.ts`
- `apps/backend/src/isp/contracts/dto/set-fixed-ip.dto.ts`
- `modulos/modulo-61-pool-ip-fixo-por-nas-backend.md`

### Modificados

- `apps/backend/src/isp/nas/nas.entity.ts`
- `apps/backend/src/isp/nas/nas.service.ts`
- `apps/backend/src/isp/nas/nas.controller.ts`
- `apps/backend/src/isp/nas/dto/update-nas.dto.ts`
- `apps/backend/src/isp/nas/mikrotik.service.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/backend/src/isp/contracts/contracts.controller.ts`
- `apps/backend/scripts/migrations/lib/create-schema.js`

---

## Deploy

```bash
node apps/backend/scripts/migrations/v031_nas_fixed_ip_pool.js --all
./deploy.sh backend
```

---

## Testes em producao (bflink — 26/06/2026)

Ambiente: contrato descartavel `id=4` (`teste.modulo61.ipfixo`), faixa RFC5737 `192.0.2.10`–`192.0.2.15` no NAS `BFLINK-BNG-JC`. **Nenhum contrato real alterado** (`id=1` luizsoaresti permaneceu `ip_address=NULL`).

| Teste | Resultado |
|-------|-----------|
| GET `/isp/nas/1/ip-pool` | `total_in_range: 6, in_use: 0, available: 6` |
| GET `/isp/nas/1/ip-pool/available` | 6 IPs listados `192.0.2.10`–`.15` |
| IP fora da faixa (`192.0.2.20`) | `IP fora da faixa configurada para este NAS` |
| Contrato sem NAS | `Contrato sem NAS associado, nao e possivel atribuir IP fixo` |
| IP em uso (outro contrato, reserva suspensa) | `Este IP ja esta em uso por outro contrato` |
| Atribuicao + sync active | Log: `Secret PPPoE 'teste.modulo61.ipfixo' atualizado ... remote-address=192.0.2.10` |
| Cleanup | Faixa NAS e `ip_address` do contrato teste restaurados para NULL |

---

*Provix — Modulo 61 — 26/06/2026*
