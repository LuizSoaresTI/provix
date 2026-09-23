# Módulo 141 — MariaDB novo tier (banco-1-k3s / banco-2-k3s) — par standalone inicial

STATUS: histórico (par standalone) + H2-B0 concluído (log_bin ligado na produção). H2-B1 (usuário de replicação + snapshot) ainda pendente. Ver modulo-142 quando existir, para o estado da conversão.

## O que foi feito (PROMPT H2 original, standalone)

- Imagem: `mariadb:11.8.6` nos dois hosts.
- banco-1-k3s (2.25.198.121 / wg 10.10.10.2): server_id=1, papel original "primário" standalone.
- banco-2-k3s (45.169.83.187 / wg 10.10.10.4): server_id=2, réplica do banco-1-k3s via GTID.
- my.cnf: gtid_strict_mode=ON, binlog_format=ROW, log_bin=ON, log_slave_updates=ON nos dois, character-set-server=utf8mb4, collation-server=utf8mb4_uca1400_ai_ci, sql_mode igual à produção (confirmado no PROMPT H1: STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION).
- Diretórios: /opt/mariadb-newtier/{config,data} em cada host, volume bind mount.
- Schemas criados (vazios, sem tabelas com dado real): provix_core, provix_radius. Nenhum provix_isp_* foi criado.
- Usuário de aplicação `provix`, host `10.10.10.%`, grants em provix_core.*, provix_radius.* e wildcard `provix_isp_%`.* (sem schema isp criado ainda).
- Usuário de replicação interno `repl_newtier`@`10.10.10.4`, grant REPLICATION SLAVE.
- Senhas (root do MariaDB, provix, replicação) geradas com openssl, salvas em /root/secrets/mariadb-newtier.env (permissão 600) nos dois hosts, arquivo copiado de banco-1 para banco-2 via scp pela rede WireGuard a partir dos aliases do k3s-dev — nunca impressas em nenhum relatório.
- Porta 3306 publicada SOMENTE nos IPs WireGuard (10.10.10.2:3306 e 10.10.10.4:3306) — nunca em 0.0.0.0 nem IP público. UFW sem regra de 3306 aberta (acesso só via WireGuard).
- Teste de replicação: CREATE TABLE provix_core.teste_replicacao no banco-1-k3s, confirmado que apareceu no banco-2-k3s, DROP TABLE no banco-1-k3s replicou sozinho (sumiu dos dois lados). Slave_IO_Running=Yes, Slave_SQL_Running=Yes, Seconds_Behind_Master=0.

## Por que este par está sendo convertido (PROMPT H2-B)

Motivo (decisão de Luiz, Sept 2026): os provedores cadastram clientes todos os dias na produção (VPS-BANCO). Um par standalone vazio ficaria desatualizado durante o período de testes antes do corte, perdendo cadastros reais. A solução é o banco-1-k3s virar réplica AO VIVO da produção (não um dump único), permitindo testar a aplicação nova por quanto tempo for preciso sem perder dados. banco-2-k3s passa a replicar em cadeia a partir do banco-1-k3s.

## Bloqueio encontrado na primeira tentativa do H2-B

O k3s-dev não tem acesso SSH à VPS-BANCO de produção (187.77.238.94) — só o srv-dev tem essa chave, por decisão de projeto (REGRAS.md reserva esse acesso ao srv-dev). O H2-B foi dividido: a parte que toca produção (diagnóstico, criação de usuário de replicação, regra de firewall, dump inicial) roda no srv-dev; a parte que configura os containers do novo tier continua rodando no k3s-dev, recebendo o material do srv-dev.

## H2-B0 — log_bin ligado na VPS-BANCO (2026-09-21)

motivo=pré-requisito da replicação ao vivo para banco-1-k3s; diagnóstico H2-B1 encontrou log_bin=OFF
autorizacao=Luiz nesta conversa (incluindo restart breve do MariaDB de produção)
server_id_producao=1 (não alterado; conflito com banco-1-k3s fica para H2-B2)

disco_antes=/ 50G, usado 2.8G (6%), livre 45G (datadir /var/lib/mysql em /)
espaco_suficiente=sim

backup_config=/root/backup-mysql-config-20260921-075712 (cópia de /etc/mysql inteiro)
drop_in=/etc/mysql/mariadb.conf.d/99-binlog-replication.cnf
50-server_cnf=não editado (expire_logs_days=10 de lá foi sobreposto pelo drop-in)
dir_binlog=/var/log/mysql criado (padrão Debian comentado em 50-server.cnf; não existia)

config:
- log_bin=/var/log/mysql/mysql-bin.log
- binlog_format=ROW
- gtid_strict_mode=ON
- binlog_expire_logs_seconds=604800 (7 dias) — variável moderna do MariaDB 11.8
- expire_logs_days=7 no mesmo drop-in (50-server tinha 10; MariaDB usa o maior dos dois se ambos existirem)

restart=systemctl restart mariadb (ok, ~5s)
validacao:
- servico=active/enabled
- SELECT 1=ok
- log_bin=ON
- SHOW MASTER STATUS=mysql-bin.000001 pos=1646
- gtid_binlog_pos=0-1-1
- VPS-APP GET https://app.provixisp.com.br/api/health = 200 {"status":"ok","database":"connected"}
- processlist: 170.233.123.29/provix/provix_radius n=4 (FreeRADIUS reconectou)
- processlist: srv1769993.hstgr.cloud/provix/provix_core n=1 (VPS-APP)
- containers FreeRADIUS (freeradius-carlos-net, freeradius-bflink) Up 4 weeks; checagem só leitura

desvio=mariadbd --validate-config --user=mysql tentou abrir o datadir já em uso, falhou o lock e abortou; o mariadbd de produção continuou active com SELECT 1 ok. Restart autorizado ocorreu depois, com sucesso.
git=nao (modulos/*.md fica local)
