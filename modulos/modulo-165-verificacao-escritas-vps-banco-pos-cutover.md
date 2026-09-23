# Modulo 165 — Verificacao de escritas na VPS-BANCO pos-cutover (PROMPT II)

STATUS: concluido (SOMENTE LEITURA)
data=2026-09-22
AUTORIZADO_POR=Luiz (inspecao)
git=nao (modulos/*.md fica local)

## Objetivo

Confirmar se, com `read_only=ON` na VPS-BANCO (`187.77.238.94`), ainda ha processos tentando escrever — e qual a origem exata.

## Resultado em uma linha

`origem_desconhecida_identificada=nao`. As unicas tentativas de escrita **recusadas** encontradas sao do FreeRADIUS `freeradius-carlos-net` (VM `170.233.123.29`), entre `2026-09-22 13:01:20` e `19:07:15` UTC (erro 1290 no `radius.log`). Apos PROMPT HH (`Ready` ~19:08:40), **zero** novos 1290. Agora o SQL aponta para MaxScale `10.10.10.1:4006`. Nenhuma conexao ativa inesperada na VPS-BANCO.

## PASSO 1 — Error log MariaDB

```
log_error_path=vazio (SHOW VARIABLES log_error = "")
config=/etc/mysql/mariadb.conf.d/50-server.cnf  (#log_error comentado)
skip_log_error=presente em 50-mysqld_safe.cnf
general_log=OFF
performance_schema=OFF
journal_mariadb_readonly_hits_desde_2026-09-21_09:50=0
```

observacao=O MariaDB **nao registra** ERROR 1290 no error log/journal neste host (logging de erro efetivamente desligado). Evidencia de tentativas recusadas veio do **cliente** FreeRADIUS (`/var/log/freeradius/radius.log` no container), nao do servidor.

### Binlog (escritas que **passaram**, nao as recusadas)

```
ultima_escrita_sucesso_binlog=2026-09-22 13:00:55 UTC
tabelas=provix_radius.radacct (Update_rows), provix_radius.radpostauth (Write_rows)
primeiro_1290_cliente_freeradius=2026-09-22 13:01:20 UTC
```

observacao=Timeline coerente: ultima escrita OK as 13:00:55; a partir de 13:01:20 o FreeRADIUS passa a receber 1290. O prompt citava read_only desde 21/09 ~09:58 (EE); no binlog ha milhares de updates em `radacct` ate 22/09 13:00 — ou seja, `read_only` passou a **bloquear de fato** por volta de **22/09 13:01 UTC**, nao em 21/09 09:58. (21/09 09:58 no binlog e so o inicio de uma sequencia de accounting ainda com sucesso.)

## PASSO 2 — Conexoes ativas

```
read_only=ON
super_read_only=(nao listado / padrao)
processlist_agora=
  - repl_newtier_prod @ 2.25.198.121 (srv1996023 / banco-1-k3s) Command=Binlog Dump (esperado)
  - root@localhost (esta sessao de inspecao)
ss_3306=ESTAB somente de 2.25.198.121:51476
conexoes_ativas_inesperadas=nenhuma
general_log=OFF (nao habilitado; nao foi ligado neste prompt)
userstat=OFF
```

Usuarios MySQL com grant (referencia, nao conexoes ativas):

| user | host |
|------|------|
| leitura_integridade | 170.233.123.28 |
| provix | 170.233.123.26, .29, 187.77.237.188, localhost, srv1769993.hstgr.cloud |
| repl_newtier_prod | 2.25.198.121 |
| phpmyadmin | localhost |

## PASSO 3 — Cruzamento com cutover

```
pm2_provix-backend=stopped
pm2_provix-frontend=stopped
pm2_olt-service=online (sem conexao TCP estabelecida para :3306/VPS-BANCO no momento)
pm2_nfcom-service=online (idem; sem ESTAB para VPS-BANCO)
freeradius-carlos-net_sql=server=10.10.10.1 port=4006 login=provix
freeradius-bflink_sql=server=10.10.10.1 port=4006 login=provix
freeradius_1290_apos_HH_Ready=0
```

### Tentativas recusadas (cliente FreeRADIUS)

```
origem=170.233.123.29 (VM FreeRADIUS) / container freeradius-carlos-net
usuario_mysql=provix@170.233.123.29
quantidade_linhas_1290_no_radius.log=1277
janela=2026-09-22 13:01:20 .. 19:07:15 UTC
operacao=SQL accounting/postauth (INSERT/UPDATE) — mensagem padrao ERROR 1290 read-only
freeradius-bflink_1290_count=0
```

## Conclusao

| Pergunta | Resposta |
|----------|----------|
| Ainda ha escritor ativo na VPS-BANCO? | Nao (so replica Binlog Dump) |
| Houve tentativas recusadas? | Sim, so FreeRADIUS carlos-net ate o HH |
| Origem desconhecida? | Nao |
| FreeRADIUS ainda aponta VPS-BANCO? | Nao (MaxScale 10.10.10.1:4006) |
| Backend/frontend VPS-APP? | Parados |

## Limites desta inspecao

- Sem error log / general_log / performance_schema no servidor, **nao ha historico server-side** de cada 1290 (IP+query).
- Evidencia de recusa = log do FreeRADIUS (confiavel para o periodo em que apontava VPS-BANCO).
- Contadores `Com_insert`/`Com_update` sao cumulativos desde o uptime e nao separam sucesso/falha.

## Servidores contatados

VPS-BANCO (187.77.238.94), VPS-APP (187.77.237.188), VM FreeRADIUS (170.233.123.29)
alteracoes=nenhuma
