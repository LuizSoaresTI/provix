# Modulo 102 — Correcao do fallback de updateStatus

**Nome:** Validacao do fallback de PATCH /isp/contracts/:id/status
**Data:** 30/08/2026
**Status:** codigo no srv-dev, aguardando revisao de Luiz antes de deploy

---

## Descricao

O metodo `updateStatus` (JWT interno, usado pelo painel) ja trata de forma segura quatro transicoes:

- `active` -> `suspended` (delega para `suspendContract`, altera RADIUS/Mikrotik)
- `suspended` -> `active` (delega para `reactivateContract`, altera RADIUS/Mikrotik)
- `inactive` -> `active` (delega para `activateFromInactive`, recria credencial PPPoE)
- qualquer -> `cancelled` (remove secret/credencial, derruba sessao, ONU, OS de recolhimento)

Qualquer outra transicao caia num fallback que apenas fazia `UPDATE contracts SET status = ?`, sem tocar na rede. Isso permitia, por exemplo, marcar um contrato cancelado como `active` sem recriar PPPoE, ou passar `active` -> `inactive` deixando o secret ativo no Mikrotik/RADIUS.

## O que foi alterado

No fallback, antes do `UPDATE`:

1. O valor de `status` e validado contra o enum real (`inactive`, `active`, `suspended`, `cancelled`). Valor fora do enum retorna 400.
2. Transicoes que nao sao uma das quatro acima (e nao sao no-op `status === status atual`) retornam 400 com mensagem clara. O banco nao e alterado.

As quatro transicoes validas e os metodos `suspendContract`, `reactivateContract` e `restoreCancelledContract` nao foram alterados. O ramo `qualquer -> cancelled` continua aceitando origem qualquer.

## Arquivos modificados

- `apps/backend/src/isp/contracts/contracts.service.ts`

## Arquivos criados

- `modulos/modulo-102-fix-updatestatus-fallback.md`

## Endpoints

Nenhum endpoint novo. Comportamento de `PATCH /api/isp/contracts/:id/status`:

- Transicoes validas: iguais as de antes
- Transicao invalida (ex.: `active` -> `inactive`, `cancelled` -> `active`): HTTP 400
- Status fora do enum (ex.: `foo`): HTTP 400

## Observacoes

- A API publica (`POST /api/v1/contracts/:id/suspend` e `/reactivate`) nao usa `updateStatus` e nao foi alterada.
- Restaurar contrato cancelado continua sendo `POST /api/isp/contracts/:id/reactivate` (`restoreCancelledContract`), que leva para `inactive`.
- Nao houve migration. Nao houve deploy nesta tarefa.
