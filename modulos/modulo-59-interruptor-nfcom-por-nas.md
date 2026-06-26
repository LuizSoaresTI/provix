# Modulo 59 — Interruptor NFCom por NAS

**Tipo:** Novo recurso — controle de emissao NFCom por concentrador (NAS)  
**Data:** 25/06/2026  
**Provedores afetados:** bflink, superget (migration v029)

---

## Descricao

Campo `nas.emite_nfcom` (default `1`) que bloqueia de forma forte a emissao de NFCom para contratos vinculados a um NAS desabilitado. O default preserva o comportamento atual de todos os NAS existentes em producao.

---

## Pontos de emissao mapeados (6 caminhos)

| # | Arquivo | Metodo | Entrada | Como obtem contract_id |
|---|---------|--------|---------|------------------------|
| 1 | `billing-scheduler.service.ts` | `emitirNfcomAutomatico` → `emissaoAutomaticaMensal` → `prepararLote` | cron 06h | via `invoices.contract_id` no SQL do lote |
| 2 | `nfcom.controller.ts` | `prepararLote` → `prepararLote` | UI Financeiro > NFCom | idem |
| 3 | `nfcom.controller.ts` | `emitirLote` → `emitirLote` | API `POST /isp/nfcom/lote` | idem |
| 4 | `nfcom.controller.ts` | `preparar` → `preparar` → `coletarDadosEmissao` | preparar individual | `invoices.contract_id` |
| 5 | `nfcom.controller.ts` | `emitir` → `emitir` → `coletarDadosEmissao` | UI fatura do cliente / reemitir | `invoices.contract_id` |
| 6 | `nfcom.controller.ts` | `aprovar` / `aprovarLote` → `aprovarETransmitir` | aprovar pendente | `nfcoms.contract_id` |

Nao ha disparo de NFCom na criacao de fatura.

---

## Implementacao

### Migration v029

- `ALTER TABLE nas ADD COLUMN emite_nfcom TINYINT(1) NOT NULL DEFAULT 1`
- Script: `apps/backend/scripts/migrations/v029_nfcom_emite_nfcom_por_nas.js`
- Aplicada em bflink e superget

### Verificacao centralizada

- `NfcomService.assertNasPermiteNfcom(slug, contractId)` em `nfcom.service.ts`
- Mensagem: `Este NAS nao esta habilitado a emitir nota fiscal NFCom`
- **Contratos com `nas_id` NULL:** emissao permitida (legado/cadastro sem NAS; bloquear poderia impedir clientes antigos sem concentrador associado)

### Lote / cron

- Filtro SQL em `prepararLote` e `emitirLote`: omite faturas de NAS com `emite_nfcom=0` (nao gera erro)
- Log informativo: `logFaturasOmitidasPorNas`

### Frontend

- Toggle "Emite NFCom" em `/rede/nas/novo` (default ligado)
- Toggle editavel em `/rede/nas/[id]` com botao Salvar
- Erros da API exibidos via `response.data.message` (ja existente em ClientBillingTab e pagina NFCom)

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/backend/scripts/migrations/v029_nfcom_emite_nfcom_por_nas.js` |
| `modulos/modulo-59-interruptor-nfcom-por-nas.md` |

## Arquivos modificados

| Arquivo |
|---------|
| `apps/backend/src/isp/nfcom/nfcom.service.ts` |
| `apps/backend/src/isp/nas/nas.entity.ts` |
| `apps/backend/src/isp/nas/nas.service.ts` |
| `apps/backend/src/isp/nas/dto/create-nas.dto.ts` |
| `apps/backend/src/isp/nas/dto/update-nas.dto.ts` |
| `apps/frontend/src/app/(admin)/rede/nas/novo/page.tsx` |
| `apps/frontend/src/app/(admin)/rede/nas/[id]/page.tsx` |

---

## Testes em producao (VPS-APP)

- Migration: `SUPERGET-BNG-NVC` confirmado com `emite_nfcom=1`
- `assertNasPermiteNfcom('superget', 6)` passou (NAS real)
- NAS descartavel `TEST-NFCOM-BLOCK` em bflink com `emite_nfcom=0`: bloqueou `assert`, `preparar`, `emitir`; removido apos teste
- Deploy: `./deploy.sh all` em 187.77.237.188 — health OK

---

## Observacoes

- Nenhuma logica fiscal (grupo fiscal, XML, impostos) foi alterada
- Endpoint `POST /isp/nfcom/lote` (emitir direto em lote) tambem recebe o filtro — caminho adicional ao cron/UI preparar
