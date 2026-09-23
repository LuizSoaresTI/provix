# Módulo 143 — MaxScale no balanceador-k3s (proxy + failover automático)

STATUS: instalado e testado — MaxScale 24.02.9 no balanceador-k3s (10.10.10.1) na frente de banco-1-k3s/banco-2-k3s. NÃO é corte: nenhuma aplicação aponta para a porta 4006. Depois do teste de failover o par NÃO é mais uma réplica ao vivo confiável da produção (ver estado final). Ver modulo-144 para a reconciliação pós-teste.

data=2026-09-21
git=nao (modulos/*.md fica local)
referencia=modulo-141 (par standalone), modulo-142 (réplica ao vivo da VPS-BANCO antes deste teste)

## Mapeamento

| Papel | Host | IP público | IP WireGuard |
|-------|------|------------|--------------|
| MaxScale | balanceador-k3s | 2.25.197.18 | 10.10.10.1 |
| MariaDB (server_id=101) | banco-1-k3s | 2.25.198.121 | 10.10.10.2 |
| MariaDB (server_id=102) | banco-2-k3s | 45.169.83.187 | 10.10.10.4 |

listener_readwritesplit=10.10.10.1:4006 (somente WireGuard)
admin_rest=127.0.0.1:8989 (nao publico)
imagem_mariadb=mariadb:11.8.6 nos dois bancos

## Usuários criados (senhas nunca neste arquivo)

No par MariaDB (CREATE no banco-1-k3s, replicou para banco-2-k3s):

- maxscale_monitor@10.10.10.1 — monitor/failover. Grants do prompt (REPLICATION CLIENT, REPLICATION SLAVE, SUPER, RELOAD, PROCESS, SHOW DATABASES) MAIS grants MariaDB 11.8 exigidos pelo mariadbmon: REPLICA MONITOR, CONNECTION ADMIN, REPLICATION MASTER ADMIN, READ_ONLY ADMIN, REPLICATION SLAVE ADMIN, BINLOG ADMIN, SET USER, EVENT, SELECT em mysql.user e mysql.global_priv. Depois SELECT em mysql.* (necessário para o MaxScale carregar a cache de usuários; sem isso a lista vinha vazia e o login na 4006 falhava com 1045).
- provix@10.10.10.1 — mesma senha de PROVIX_DB_PASSWORD já existente; grants iguais ao provix@10.10.10.% (ALL em provix_core.*, provix_radius.*, provix_isp_%.*).
- repl_newtier@10.10.10.2 — mesmo REPL_PASSWORD; GRANT REPLICATION SLAVE (para auto_rejoin na direção inversa banco-1 ← banco-2). repl_newtier@10.10.10.4 já existia (modulo-141).

Segredos no balanceador-k3s: /root/secrets/maxscale-newtier.env (600) com MAXSCALE_MONITOR_PASSWORD (gerada openssl) e REPL_PASSWORD (cópia da chave já existente, sem imprimir). /etc/maxscale.cnf 640 root:maxscale.

## MaxScale

versao=24.02.9~trixie-1 (repositorio oficial dlm.mariadb.com latest para Debian 13; a série 25.10 nao tinha Release file para trixie)
compativel_mariadb_11.8=sim (24.02 é LTS)

Arquivo: /etc/maxscale.cnf

- [maxscale] threads=auto, admin_host=127.0.0.1
- servers banco-1-k3s=10.10.10.2:3306, banco-2-k3s=10.10.10.4:3306
- [MariaDB-Monitor] mariadbmon, auto_failover=true, auto_rejoin=true, replication_user=repl_newtier, monitor_interval=2s, failcount=5
- [Read-Write-Service] readwritesplit, user=maxscale_monitor (nao provix: o user do service é quem lê mysql.* para autenticar clientes; clientes conectam como provix)
- [Read-Write-Listener] address=10.10.10.1 port=4006

enforce_simple_topology=NAO — essa opção forçaria auto_failover/auto_rejoin e removeria fontes extras de replicação (o vínculo com a VPS-BANCO) mesmo sem teste.

### Decisão auto_rejoin=true neste estágio (réplica-de-produção)

Desejável DEPOIS do corte (HA clássico: o antigo primário volta como réplica). DURANTE a fase réplica-da-VPS-BANCO é arriscado: um failover promove banco-2 e o MaxScale tenta apontá-lo à produção com replication_user=repl_newtier (usuario interno, nao repl_newtier_prod, e o firewall da VPS-BANCO so libera o IP do banco-1). No teste, auto_rejoin NAO redirecionou banco-1 para banco-2: banco-1 voltou ainda como slave da produção.

## Firewall

UFW no balanceador-k3s: 4006/tcp ALLOW somente from 10.10.10.0/24 to 10.10.10.1. Nenhuma regra 4006 para IP público. ss confirma LISTEN só em 10.10.10.1:4006.

## Passo 4 — roteamento (antes do failover)

maxctrl list servers (antes do teste):
- banco-1-k3s: Master, Running, Slave of External Server
- banco-2-k3s: Slave, Running

Escrita via 10.10.10.1:4006 como provix criou provix_core.teste_maxscale_prompt_i e INSERT "passo4-write" no banco-1 (server_id=101); SELECT subsequente caiu no banco-2 (server_id=102). Linha visível nos dois.

## Particularidade GTID (domain_id=0)

Qualquer escrita LOCAL no banco-1 (CREATE USER, GRANT, INSERT de teste) gera GTID 0-101-* no MESMO gtid_domain_id=0 da produção (0-1-*). Com gtid_strict_mode=ON isso quebra Slave_SQL_Running (erro 1950, sequência fora de ordem). Mitigação usada neste prompt (igual H2-B2): RESET MASTER (só binlog) + SET gtid_slave_pos de volta à posição de produção. Isso NÃO é sustentável para writes de aplicação no banco-1 enquanto ele for réplica da VPS-BANCO.

## Passo 5 — teste de failover

Pré-condição reconfirmada: banco-1 Slave_IO/SQL=Yes, Seconds_Behind_Master=0, ligado a 187.77.238.94.

1. docker stop mariadb-newtier no banco-1-k3s.
2. Primeira tentativa: MaxScale recusou failover porque gtid_binlog_pos estava vazio (efeito do RESET MASTER). docker start, espera de eventos de produção até gtid_binlog_pos=0-1-42, par em sync.
3. Segundo docker stop. Auto-failover promoveu banco-2-k3s a Master (confirmado em maxctrl list servers: Master, Running, Slave of External Server connecting).
4. docker start banco-1. auto_rejoin NAO o colocou como réplica de banco-2; voltou Slave of External Server (produção).

## Estado final do par (DEPOIS do teste — NÃO reconectar produção neste prompt)

- Primário do cluster MaxScale: banco-2-k3s (10.10.10.4). MaxScale apontou CHANGE MASTER para VPS-BANCO 187.77.238.94 com usuario repl_newtier (nao o usuario de producao). Last_IO_Error: connection timed out. Gtid_IO_Pos=0-1-42. Nao replica da produção.
- banco-1-k3s: de novo réplica da VPS-BANCO (Slave_IO=Yes, Slave_SQL=Yes, Seconds_Behind_Master=0, Gtid_IO_Pos avançou até 0-1-45). Nao é réplica de banco-2. MaxScale: Running, Slave of External Server (sem papel Master/Slave do cluster).
- Os dois divergiram (banco-1 à frente em GTID de produção). O par NÃO é réplica ao vivo confiável. Reconexão/reconciliação manual fica para prompt futuro (qual host religar à produção, e se o MaxScale deve voltar a ver banco-1 como master do cluster).

Nenhuma aplicação foi redirecionada. VPS-BANCO/VPS-APP/FreeRADIUS nao foram acessados deste prompt.

## Arquivos

- /etc/maxscale.cnf e /etc/maxscale.cnf.bak-prompt-i no balanceador-k3s
- /root/secrets/maxscale-newtier.env no balanceador-k3s
- /etc/apt/sources.list.d/mariadb.sources (só MaxScale, --skip-server --skip-tools)
