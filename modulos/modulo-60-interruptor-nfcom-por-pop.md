# Modulo 60 — Interruptor NFCom por POP

**Tipo:** Migracao do modulo 59 (NAS) para nivel POP  
**Data:** 25/06/2026  
**Substitui:** `modulo-59-interruptor-nfcom-por-nas.md`

---

## Descricao

O interruptor de emissao NFCom migrou de `nas.emite_nfcom` (modulo 59) para `pops.emite_nfcom`. Decisao fiscal por localidade (POP), nao por concentrador (NAS). A configuracao fica em **Configuracoes > NFCom**, secao **Emissao por Localidade**.

`nas.emite_nfcom` foi removido (sem dado morto).

---

## Migration v030

- `ALTER TABLE pops ADD COLUMN emite_nfcom TINYINT(1) NOT NULL DEFAULT 1`
- `ALTER TABLE nas DROP COLUMN IF EXISTS emite_nfcom`
- Script: `apps/backend/scripts/migrations/v030_nfcom_emite_nfcom_por_pop.js`
- Aplicada em bflink e superget

---

## Verificacao centralizada

- `NfcomService.assertPopPermiteNfcom(slug, contractId)`
- POP efetivo: `COALESCE(contracts.pop_id, nas.pop_id)` via JOIN em `nas`
- Mensagem: `Este POP nao esta habilitado a emitir nota fiscal NFCom`
- POP nao resolvivel (ambos NULL): **permite** emissao (legado, mesma regra do modulo 59)

### Pontos instrumentados (6 caminhos)

1. Cron 06h → `prepararLote` (filtro SQL + log omitidos)
2. `POST /isp/nfcom/preparar-lote`
3. `POST /isp/nfcom/lote` (`emitirLote`)
4. `POST /isp/nfcom/preparar/:invoiceId` → `coletarDadosEmissao`
5. `POST /isp/nfcom/emitir/:invoiceId` → `coletarDadosEmissao`
6. `POST /isp/nfcom/:id/aprovar` e `aprovar-lote` → `aprovarETransmitir`

---

## Frontend

- Secao **Emissao por Localidade** em `/configuracoes/nfcom` (`apps/frontend/src/app/(admin)/configuracoes/nfcom/page.tsx`)
- Lista POPs via `GET /isp/pops`, toggle salva via `PATCH /isp/pops/:id` com `emiteNfcom`
- Removidos toggles de NFCom em `/rede/nas/novo` e `/rede/nas/[id]` (modulo 59)

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/backend/scripts/migrations/v030_nfcom_emite_nfcom_por_pop.js` |
| `modulos/modulo-60-interruptor-nfcom-por-pop.md` |

## Arquivos modificados

| Arquivo |
|---------|
| `apps/backend/src/isp/nfcom/nfcom.service.ts` |
| `apps/backend/src/isp/pops/dto/update-pop.dto.ts` |
| `apps/backend/src/isp/pops/pops.service.ts` |
| `apps/backend/src/isp/nas/nas.entity.ts` |
| `apps/backend/src/isp/nas/nas.service.ts` |
| `apps/backend/src/isp/nas/dto/create-nas.dto.ts` |
| `apps/backend/src/isp/nas/dto/update-nas.dto.ts` |
| `apps/frontend/src/app/(admin)/configuracoes/nfcom/page.tsx` |
| `apps/frontend/src/app/(admin)/rede/nas/novo/page.tsx` |
| `apps/frontend/src/app/(admin)/rede/nas/[id]/page.tsx` |

---

## Observacoes

- Pagina `/rede/pops/[id]/editar` continua inexistente (bug separado, fora do escopo)
- Nenhuma logica fiscal (XML, impostos, grupo fiscal) foi alterada
