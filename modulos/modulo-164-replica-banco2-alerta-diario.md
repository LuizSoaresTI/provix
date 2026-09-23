# Módulo 164 — Réplica banco-1 → banco-2 e alerta diário por schema

STATUS: ativo. Réplica antiga VPS-BANCO → banco-1 parada de vez. Cópia ao vivo permanece banco-1 → banco-2. Heartbeat velho no banco-1 desligado. Relatório WhatsApp diário 00:00 no banco-2: integridade + sucesso por provedor/schema com escrita.

data=2026-09-23
git=nao (modulos/*.md fica local)
referencia=modulo-151 (monitor antigo no banco-1)

## Topologia

```
Mestre:  banco-1-k3s  10.10.10.2 / 2.25.198.121
Réplica: banco-2-k3s  10.10.10.4 / 45.169.83.187
```

INSERT/UPDATE/DELETE no banco-1 já vão ao banco-2 o dia inteiro (atraso 0).
O job das 00:00 só mede, compara e avisa. Não faz dump.

## O que foi parado no banco-1

- `STOP SLAVE; RESET SLAVE ALL;` — SHOW SLAVE STATUS vazio (origem 187.77.238.94 removida)
- `provix-replicacao-monitor.timer` disable --now
- script antigo permanece em `/usr/local/sbin/monitor-replicacao-banco1.py` (não roda)

## Monitor novo no banco-2

```
script=/usr/local/sbin/monitor-replica-banco2.py
timer=provix-replica-banco2.timer  OnCalendar=00:00 America/Fortaleza
log=/var/log/provix/replica-banco2.log
state=/var/log/provix/replica-banco2.state
logrotate=/etc/logrotate.d/provix-replica-banco2
```

Primeira âncora gravada em 2026-09-23 00:54 (binlog local + tamanho por schema).
Primeiro WhatsApp de sucesso: 2026-09-24 00:00, só schemas com escrita na janela.

Schemas do alerta: `provix_isp_*` e `provix_core`.
`provix_radius` não gera sucesso (escrita contínua de sessão).

## Mensagem de sucesso

- Sincronização Realizada com Sucesso
- Provedor / Schema
- servidor banco-2 + origem banco-1 (nome e IP)
- Início / Fim da janela
- Tamanho sincronizado (bytes do binlog daquele schema)
- Tamanho no início / Tamanho final (banco-2)
- Integridade: tabelas iguais; tamanho banco-1 / banco-2

Integridade PROBLEMA só se faltar/sobrar tabela ou a réplica banco-2 estiver parada.
Tamanho InnoDB pode diferir alguns MB (fragmentação) com dados iguais — isso não gera alarme.

## Observações

- Sem `START SLAVE` no banco-1.
- Token Evolution copiado para banco-2 (600); não documentado.
- Dry-run 2026-09-23: replica SAUDAVEL, 0 mensagens (janela recém-ancorada).
