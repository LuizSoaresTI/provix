# Atualização — Heartbeat mostra nome e IP da sincronização

STATUS: aplicado no banco-1-k3s. O alerta WhatsApp do monitor de replicação agora identifica o servidor local e a origem (Master_Host).

data=2026-09-23
git=nao (modulos/*.md fica local)
referencia=modulo-151 (monitor de replicacao WhatsApp)

## O que mudou

O heartbeat dizia só `PROBLEMA` / `gtid` / `detalhe`. Não dizia **quem replica de quem**.

Agora toda mensagem (HEARTBEAT, PROBLEMA, RECUPERADA) inclui:

```
servidor=banco-1-k3s (srv1996023)
ip=2.25.198.121  wg=10.10.10.2
origem=VPS-BANCO 187.77.238.94:3306
```

- `servidor` / `ip` / `wg` = onde o script corre (réplica local)
- `origem` = `Master_Host` + porta do `SHOW SLAVE STATUS` (fonte da cópia)

## Arquivos

No banco-1-k3s:
- /usr/local/sbin/monitor-replicacao-banco1.py (alterado)
- backup: /usr/local/sbin/monitor-replicacao-banco1.py.bak-20260923

No srv-dev:
- este arquivo

## Observações

- Sem `START SLAVE`. Sem alteração de replicação.
- Token Evolution e destino do grupo não entram no alerta.
- `origem` vem do status da réplica; se a consulta falhar, fica `mestre ?:3306`.
