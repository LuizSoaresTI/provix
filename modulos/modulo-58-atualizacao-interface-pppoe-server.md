# Modulo 58 — Atualizacao interface PPPoE server

**Data:** 25/06/2026

---

## Correcao

A coluna **Interface** exibia a interface dinamica do cliente (`<pppoe-login>`), incorreta.

O operador precisa do **servidor PPPoE** (service-name), no formato exibido no Mikrotik:

```
pppoe-server {service-name}
```

Exemplo SuperGet: `pppoe-server VLAN-1001-OLT-HW-NVC`  
Exemplo generico: `pppoe-server internet`

---

## Origem do dado

`/interface/pppoe-server/print` — campo `service` (service-name do servidor), cruzado pelo `user` (login PPPoE).

Nao usar `/interface/print` tipo `pppoe-in` (interface virtual por cliente).

---

## Arquivo alterado

- `apps/backend/src/isp/nas/mikrotik.service.ts` — `formatPppoeServerInterfaceLabel()`, `listActivePppoeSessions()`

Apos deploy: rodar sync PPPoE para atualizar `interface_name` nas sessoes abertas.
