# Correcao — erro 500 ao atribuir IP fixo (contrato 3)

## Problema

`PATCH /api/isp/contracts/3/fixed-ip` retornava HTTP 500.

Log do backend:
```
invalid value for argument remote-address
remote-address=170.244.120.0
```

## Causa

1. A faixa do NAS bflink (`170.244.120.0`–`170.244.120.254`) incluia o endereco de rede `.0` como primeiro IP disponivel no seletor.
2. O Mikrotik rejeita `.0` como `remote-address` em secrets PPPoE.
3. O erro do Mikrotik nao era capturado em `applyMikrotik`, propagando 500 ao frontend.
4. Ao remover IP fixo, `=remote-address=` vazio tambem e invalido no Mikrotik (deve usar `/ppp/secret/unset`).

## Correcao

- `fixed-ip-pool.util.ts`: excluir IPs com ultimo octeto `.0` e `.255` do pool atribuivel.
- `nas.service.ts`: validar IP atribuivel em `assertIpAvailableOnNas`; resumo do pool conta apenas hosts validos.
- `mikrotik.service.ts`: limpar `remote-address` via `/ppp/secret/unset` em vez de string vazia.
- `contracts.service.ts`: `applyMikrotik` com try/catch — retorna aviso em vez de 500.

## Arquivos modificados

- `apps/backend/src/isp/nas/fixed-ip-pool.util.ts`
- `apps/backend/src/isp/nas/nas.service.ts`
- `apps/backend/src/isp/nas/mikrotik.service.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`

## Observacao

Recomendado configurar faixas com inicio `.1` (ex: `170.244.120.1`–`170.244.120.254`). O sistema agora ignora `.0` e `.255` automaticamente.
