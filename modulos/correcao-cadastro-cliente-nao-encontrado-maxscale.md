# Correcao — Cliente nao encontrado no cadastro (contrato nao criado)

data=2026-09-22
sintoma=ao cadastrar em /clientes/novo: alert "Cliente nao encontrado"; cliente e criado (ex.: id 347) mas contrato nao
ambiente=app-k3s + MaxScale 10.10.10.1:4006

## Causa

1. `ClientsService.create` faz INSERT e em seguida `findOne` em **outra conexao** do pool TypeORM.
2. MaxScale `readwritesplit` com `causal_reads=none` pode enviar o SELECT para a replica antes do lag zerar → 404 "Cliente nao encontrado".
3. O frontend (`clientes/novo`) aborta o fluxo e **nao** chama `POST /isp/contracts`.
4. Agravante observado: MaxScale estava roteando sessoes novas para banco-2 (server_id=102, Slave) em vez do Master banco-1; `causal_reads` ausente.

## Mitigacao imediata (producao — aplicada)

- `maxctrl set server banco-2-k3s maintenance` — trafego so no banco-1
- `/etc/maxscale.cnf`: `causal_reads=local`, `causal_reads_timeout=10s`, `master_accept_reads=true` + `systemctl restart maxscale`
- backup config: `/etc/maxscale.cnf.bak-ff-causal-*` no balanceador-k3s
- `kubectl rollout restart deploy/backend` (provix-test) para limpar sessoes antigas

reversao_banco2=`maxctrl clear server banco-2-k3s maintenance` (so apos confirmar topologia/writes no master)

## Correcao de codigo (srv-dev — pendente deploy imagem)

arquivo=`apps/backend/src/isp/clients/clients.service.ts`
mudanca=`create()` usa QueryRunner (mesma conexao INSERT+SELECT) + retry curto

## Cliente afetado reportado

- superget client id=347 FRANCISCO LUIZ BEZERRA SOARES — **sem contrato**
- acao usuario: abrir ficha e criar contrato manualmente em /clientes/347 (aba contratos / novo contrato), ou cadastrar de novo apos a mitigacao

## Validacao pos-mitigacao

- MaxScale `@@server_id` via app → 101 (banco-1)
- `causal_reads=local` ativo no service
- banco-2 em Maintenance

*correcao-cadastro-cliente-nao-encontrado-maxscale.md*
