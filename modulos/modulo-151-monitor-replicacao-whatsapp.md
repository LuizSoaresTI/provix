# Módulo 151 — Monitor de replicação banco-1-k3s com alerta WhatsApp (PROMPT Q)

STATUS: ativo. Script Python + systemd timer a cada 5 min no banco-1-k3s. Alerta WhatsApp via Evolution API (instância `adtelecom`) no grupo informado por Luiz. Heartbeat nas mesmas horas dos backups (00/06/12/18 America/Fortaleza). Log persistente + logrotate 30 dias. Resumo por schema via SHOW BINLOG EVENTS (Table_map) no binlog local. NÃO toca produção além da réplica já existente.

data=2026-09-21
git=nao (modulos/*.md fica local)
referencia=modulo-142 (cadeia viva), modulo-144 (topologia pos-failover)

## Host e escopo

```
host=banco-1-k3s srv1996023 2.25.198.121 / wg 10.10.10.2
papel=réplica ao vivo da VPS-BANCO (Master_Host=187.77.238.94)
executado_via=k3s-dev (ssh banco-1-k3s)
producao_alterada=nao
```

## Integração WhatsApp (Evolution API — dados de Luiz)

```
endpoint=http://45.169.83.186:8080/message/sendText/adtelecom
versao_api=2.3.7
header=apikey (valor so em arquivo 600)
destino=grupo WhatsApp (campo number = ...@g.us; valor so no .env)
payload={"number":"<destino>","text":"<mensagem>"}
```

Arquivo de segredos (unica fonte do script):

```
/root/secrets/evolution-api.env  modo=600
chaves=EVOLUTION_API_URL,EVOLUTION_API_KEY,EVOLUTION_DESTINATION
```

Token NUNCA impresso em relatório, unit systemd, log ou ps (lido do arquivo pelo Python).

## Script e agendamento

```
script=/usr/local/sbin/monitor-replicacao-banco1.py
service=provix-replicacao-monitor.service (oneshot)
timer=provix-replicacao-monitor.timer  OnUnitActiveSec=5min OnBootSec=2min
timezone_logica=America/Fortaleza
```

Regras de estado:
- SAUDÁVEL = Slave_IO_Running=Yes E Slave_SQL_Running=Yes E Seconds_Behind_Master <= 60
- PROBLEMA = qualquer desvio (parado, erro, atraso > 60s)
- Anti-spam: só alerta PROBLEMA na transição SAUDÁVEL→PROBLEMA (ou primeira checagem em PROBLEMA); só alerta SAUDÁVEL (recuperação) na transição PROBLEMA→SAUDÁVEL
- Heartbeat a cada slot 00/06/12/18 (mesmo se nada mudou), incluindo resumo por schema

## Log e rotação

```
log=/var/log/provix/replicacao-banco1.log
state=/var/log/provix/replicacao-banco1.state
schema_state=/var/log/provix/replicacao-schema-activity.state
logrotate=/etc/logrotate.d/provix-replicacao-banco1  (daily, rotate 30, compress, copytruncate)
```

Cada checagem grava linha com timestamp, estado, IO/SQL, seconds_behind, gtid.

## Resumo por schema / provedor

Mecanismo: `SHOW BINLOG EVENTS IN '<file>' FROM <pos> LIMIT 500` (até 40 lotes) no **binlog local** do banco-1 (`log_bin=ON`, necessário para a cadeia com banco-2). Regex de Table_map: `table_id: N (schema.table)`.

- Schemas `provix_isp_*` → slug do provedor no resumo
- `provix_core` / `provix_radius` listados separados
- `mysql` / `phpmyadmin` / system schemas ignorados no resumo "por provedor"
- Pending acumula entre mensagens; posição do binlog só avança/commit após envio WhatsApp OK
- Se a extração falhar, o alerta de saúde da réplica continua (schema_err no state; não bloqueia)

Teste real: atividade `provix_radius.radacct` (updates FreeRADIUS) apareceu no resumo (`last_summary_schemas=["provix_radius"]`).

## Testes executados (2026-09-21)

1. Conectividade `45.169.83.186:8080` OK; Evolution 2.3.7 welcome JSON.
2. Heartbeat forçado / slot: WhatsApp HTTP 201.
3. `STOP SLAVE` → alerta PROBLEMA HTTP 201 → `START SLAVE` → alerta SAUDÁVEL (recuperação) HTTP 201.
4. Pós-teste: Slave_IO=Yes, Slave_SQL=Yes, Seconds_Behind_Master=0, Gtid_IO_Pos avançando (ex.: 0-1-118).

## Observação de execução

Durante o PROMPT Q houve um segundo timer/script paralelo (`provix-monitor-replicacao-banco1.*`) que falhou ao parsear SHOW SLAVE STATUS e gerou um alerta falso. Esse duplicado foi **desabilitado e removido**. Canônico: `/usr/local/sbin/monitor-replicacao-banco1.py` + `provix-replicacao-monitor.timer`.

## Arquivos

No banco-1-k3s:
- /usr/local/sbin/monitor-replicacao-banco1.py
- /etc/systemd/system/provix-replicacao-monitor.{service,timer}
- /etc/logrotate.d/provix-replicacao-banco1
- /root/secrets/evolution-api.env (600)
- /var/log/provix/replicacao-banco1.{log,state} e replicacao-schema-activity.state

No srv-dev:
- este modulo (local, sem git)

servidores_de_producao_contatados_neste_prompt=nenhum (só leitura via réplica)
aplicacao_redirecionada=nao
segredo_impresso_no_relatorio=nao
