# Modulo OLT — Provix

Integracao com OLTs Huawei GPON via SSH: cadastro de OLTs, templates de provisionamento, ONUs por contrato e registro de ONUs autorizadas.

---

## Estrutura

### Backend (`apps/backend/src/isp/olt/`)

| Arquivo | Funcao |
|---------|--------|
| `olt.service.ts` / `olt.controller.ts` | CRUD OLTs, teste SSH, autofind |
| `olt-templates.service.ts` | Templates provision/remove com variaveis |
| `onu.service.ts` / `onu.controller.ts` | ONU por contrato, provision, remove, status |
| `ssh-executor.service.ts` | Execucao SSH interativa Huawei |
| `authorized-onus.service.ts` | Registro de ONUs autorizadas |
| `authorized-onus.controller.ts` | API ONU autorizadas |

### Frontend

| Rota | Pagina |
|------|--------|
| `/configuracoes/olts` | OLTs cadastradas + aba ONU Autorizadas |
| `/configuracoes/olts/templates` | Templates de provisionamento |
| `/configuracoes/olts/autorizadas` | Redireciona para `/configuracoes/olts?tab=onus` |

### Tabelas (schema `provix_isp_{slug}`)

- `olts` — equipamentos OLT
- `olt_templates` — scripts provision/remove
- `contract_onus` — ONU vinculada ao contrato
- `authorized_onus` — registro historico de ONUs provisionadas

---

## Endpoints OLT

```
GET/POST/PATCH     /api/isp/olts
POST               /api/isp/olts/:id/test-connection
POST               /api/isp/olts/:id/autofind
GET/POST/PATCH/DEL /api/isp/olt-templates
GET/POST           /api/isp/contracts/:id/onu
POST               /api/isp/contracts/:id/onu/provision
POST               /api/isp/contracts/:id/onu/remove
GET                /api/isp/contracts/:id/onu/status
```

## Endpoints ONU Autorizadas

```
GET    /api/isp/authorized-onus              lista ONUs (?olt_id=)
GET    /api/isp/authorized-onus/:id          detalhe ONU
GET    /api/isp/authorized-onus/:id/report   relatorio completo
PATCH  /api/isp/authorized-onus/:id          alterar VLAN, slot, port, etc.
DELETE /api/isp/authorized-onus/:id          remover (soft delete)
```

---

## Variaveis de template

`{serial_number}`, `{serial}`, `{sn}`, `{slot}`, `{port}`, `{pon}`, `{ont_id}`, `{onu}`, `{lineprofile}`, `{srvprofile}`, `{vlan}`, `{cliente_nome}`, `{pppoe_login}`, `{desc}`, `{descricao}`, `{description}`, `{fsp}`

---

## Consulta de sinal ONU (05/06/2026)

Comando Huawei via SSH (port + ont_id):

```
interface gpon 0/{slot}
display ont optical-info {port} {ont_id}
quit
quit
```

- Endpoint `GET /api/isp/contracts/:id/onu/status`
- Parse `Rx optical power(dBm)` e `OLT Rx ONT optical power(dBm)`
- Botao **Atualizar Sinal** na aba ONU do contrato (requer ONT ID cadastrado)


- Prompt `{ <cr>|ont-type<K> }:` confirmado com Enter
- Provisionamento em duas fases: `ont add` + parse ONTID + demais comandos
- Timeout SSH 120s
- Ver `modulos/modulo-olt-provision-timeout.md`

---

## Atualizacao — ONU Autorizadas (05/06/2026)

- Tabela `authorized_onus` criada em cada schema de provedor
- Script: `apps/backend/scripts/migrate-authorized-onus.js`
- Registro automatico ao provisionar ONU com sucesso (`OnuService.provision`)
- Soft delete ao remover ONU da OLT (`OnuService.remove`)
- Endpoint `GET /api/isp/authorized-onus`
- Endpoint `GET /api/isp/authorized-onus/:id/report`
- Pagina `/configuracoes/olts` com aba **ONU Autorizadas** (nao pagina separada)
- Botoes: Alterar (amarelo), Excluir (vermelho), ONU Autorizada (verde)
- Modal relatorio com dados da ONU, cliente vinculado, sessoes PPPoE e historico
- Botao verde "ONU Autorizadas" no cabecalho da pagina de OLTs
- Item no menu Configuracoes > ONU Autorizadas (`/configuracoes/olts?tab=onus`)

### Arquivos criados/modificados

**Backend:**
- `apps/backend/scripts/migrate-authorized-onus.js`
- `apps/backend/src/isp/olt/authorized-onus.service.ts`
- `apps/backend/src/isp/olt/authorized-onus.controller.ts`
- `apps/backend/src/isp/olt/olt.module.ts`
- `apps/backend/src/isp/olt/onu.service.ts`

**Frontend:**
- `apps/frontend/src/lib/olt-api.ts`
- `apps/frontend/src/components/olt/AuthorizedOnusSection.tsx`
- `apps/frontend/src/app/(admin)/configuracoes/olts/page.tsx`
- `apps/frontend/src/app/(admin)/configuracoes/olts/autorizadas/page.tsx` (redirect)
- `apps/frontend/src/components/layout/ProviderSidebar.tsx`

### Deploy

```bash
cd apps/backend && node scripts/migrate-authorized-onus.js
cd /var/www/provix && ./deploy.sh all
```
