# Relatorio — Correcao coluna Interface (service-name PPPoE)

**Modulo:** 58 (atualizacao)  
**Data:** 25/06/2026  
**Ambiente:** VPS-APP `187.77.237.188` — https://app.provixisp.com.br  
**Status:** Concluido — deploy e sync validados

---

## 1. Objetivo

Ajustar a coluna **Interface** do relatorio **Clientes Conectados** para exibir apenas o **service-name** do servidor PPPoE no Mikrotik, sem o prefixo `pppoe-server`.

**Relatorio:** `/relatorios/tecnico/clientes-conectados`  
**Endpoint:** `GET /api/isp/reports/tecnico/clientes-conectados`

---

## 2. Problema

Na iteracao anterior, a interface passou a usar o service-name correto (`/interface/pppoe-server/print`), porem o rotulo era formatado como:

```text
pppoe-server VLAN-1001-OLT-HW-NVC
```

O operador solicitou exibir somente o nome do servico, como aparece no campo `service` do Mikrotik:

```text
VLAN-1001-OLT-HW-NVC
```

---

## 3. Solucao

Funcao `formatPppoeServerInterfaceLabel()` em `mikrotik.service.ts`:

- Retorna o service-name trimado
- Remove prefixo `pppoe-server ` caso ja venha no valor (defesa contra dados legados)

Persistencia continua em `pppoe_sessions.interface_name`, preenchida pelo job de sync PPPoE (modulo 57).

---

## 4. Arquivos alterados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/isp/nas/mikrotik.service.ts` | `formatPppoeServerInterfaceLabel()` — apenas service-name |
| `modulos/modulo-58-atualizacao-interface-pppoe-server.md` | Documentacao atualizada |
| `modulos/relatorio-correcao-interface-pppoe-service-name.md` | Este relatorio |

---

## 5. Validacao (SuperGet)

| Item | Resultado |
|------|-----------|
| NAS | SUPERGET-BNG-NVC |
| Service-name Mikrotik | `VLAN-1001-OLT-HW-NVC` |
| Valor em `interface_name` apos sync | `VLAN-1001-OLT-HW-NVC` |
| Deploy backend VPS-APP | OK |
| Sync PPPoE manual pos-deploy | OK |

---

## 6. Observacoes

- Sessoes ja abertas precisam de um ciclo do sync PPPoE (job a cada 5 min ou execucao manual) para atualizar `interface_name`.
- Dashboard modulo 56 e demais telas que nao exibem `interface_name` nao foram alterados.
- A coluna `interface` em `pppoe_sessions` continua armazenando MAC/caller-id; `interface_name` e exclusiva do service-name.
