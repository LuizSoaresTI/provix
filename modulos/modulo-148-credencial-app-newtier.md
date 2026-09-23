# Módulo 148 — Credencial dedicada `provix_app` no novo tier (PROMPT N)

STATUS: concluído. Usuário `provix_app` criado de forma idêntica em banco-1-k3s e banco-2-k3s, fora do binlog (`SET SESSION sql_log_bin=0`). Grants só DML nos schemas da aplicação. Validado via MaxScale 10.10.10.1:4006. Senha não está neste arquivo.

data=2026-09-21
git=nao (modulos/*.md fica local)
referencia=modulo-141 (usuario `provix@10.10.10.%` com ALL), modulo-142 (replica viva), modulo-143 (MaxScale; risco GTID de writes locais), modulo-144 (par reconciliado)

## Motivo

Separar a credencial da aplicação da de replicação (`repl_newtier_prod` / `repl_newtier`) e da de monitoramento (`maxscale_monitor`). Luiz: a aplicação usa usuário próprio, privilégios mínimos, nunca reaproveitar senha de réplica/MaxScale.

Nome: `provix_app` (não o `provix` da convenção DB_USER do .env). Já existia `provix@10.10.10.%` / `provix@10.10.10.1` com ALL em provix_core/radius/isp_*. O usuário novo é restrito (só DML, só hosts da malha do app/MaxScale).

## sql_log_bin=0

banco-1-k3s replica a VPS-BANCO no mesmo `gtid_domain_id=0`. CREATE USER/GRANT locais geram GTID 0-101-* e quebram o SQL thread (já aconteceu no H2-B2 e no PROMPT I; exigiu RESET MASTER).

Nesta sessão, ANTES de CREATE/GRANT: `SET SESSION sql_log_bin = 0;` na mesma conexão root. Operação não vai ao binlog, não gera GTID, não replica. Por isso o usuário foi criado MANUALMENTE nos dois hosts.

Prova banco-1: session_sql_log_bin=0; gtid_binlog_pos 0-1-82 antes=depois; SHOW MASTER STATUS mysql-bin.000003 pos=58522 inalterado.

Prova banco-2: session_sql_log_bin=0; gtid_binlog_pos 0-1-82 antes=depois; mysql-bin.000001 pos=58508 inalterado.

Réplica banco-2 ← banco-1 depois: Slave_IO=Yes, Slave_SQL=Yes, Seconds_Behind_Master=0, Master_Host=10.10.10.2. (Gtid_IO_Pos avançou 0-1-82→0-1-84 por eventos de produção, não pelo CREATE USER.)

## Origem do GRANT (passo 2, medido)

cidr_pods=10.42.0.0/16 (flannel masq; podCIDR do nó=10.42.0.0/24; cni0 10.42.0.0/24). Sem config.yaml; k3s default cluster-cidr.

Pod de teste `srcprobe` IP=10.42.0.9 conectou em 10.10.10.1:4006. tcpdump no wg0 do balanceador: SYN de **10.10.10.3** (IP WireGuard do node app-k3s), não 10.42.0.9. Flannel MASQUERADE `saddr 10.42.0.0/16`.

origem_cliente=`provix_app`@`10.10.10.3`

MaxScale abre a sessão no MariaDB a partir de 10.10.10.1 (mesmo padrão do `provix@10.10.10.1` no PROMPT I). SELECT USER() via 4006 retornou `provix_app@10.10.10.1`. Sem essa conta o backend recusaria.

origem_backend=`provix_app`@`10.10.10.1` (necessária; não é abertura para o mundo)

Não foi criado `@10.10.10.%` nem `@10.42.%`. k3s-dev (10.10.10.5) não autenticaria — o teste do passo 5 foi no app-k3s, origem real da aplicação.

## Senha

gerada=openssl rand -base64 32 (44 caracteres)
arquivo_banco-1=/root/secrets/provix-app-newtier.env (600)
arquivo_app-k3s=/root/secrets/provix-app-newtier.env (600)
conteudo=DB_USER / DB_PASS (valor não registrado)
nao_salvo_em=k3s-dev, banco-2-k3s, modulos/, relatorio
nao_reaproveitada_de=repl_newtier_prod, MaxScale, PROVIX_DB_PASSWORD

## Grants (idênticos nos dois hosts, nos dois @host)

Privilegio: SELECT, INSERT, UPDATE, DELETE. Sem DDL (CREATE/ALTER/INDEX/REFERENCES). Sem REPLICATION, SUPER, GRANT OPTION, sem schema `mysql`.

USER_PRIVILEGES do usuário: só USAGE.

Schemas reais (SHOW DATABASES; o prompt listou slugs — os nomes no MariaDB são `provix_isp_*`):

- provix_core
- provix_radius
- provix_isp_bflink
- provix_isp_carlos-net
- provix_isp_hi-digital
- provix_isp_lv-telecom
- provix_isp_mkauth-import-test
- provix_isp_superget

DDL não concedido: `synchronize: false` no TypeORM (apps/backend/src/app.module.ts). Migrations são scripts separados, não o runtime da API. Migrations futuras precisam de grants extras ou usuário próprio — decisão de arquitetura, fora deste prompt.

## Validação via MaxScale (10.10.10.1:4006)

Cliente mariadb 11.8.6 instalado no app-k3s só para o teste. Conexão a partir de 10.10.10.3.

```
SELECT 1                              -> 1
SELECT COUNT(*) FROM provix_core.providers -> 6
SELECT COUNT(*) FROM provix_isp_bflink.clients -> 3
SELECT 1 FROM mysql.user              -> ERROR 1142 (negado)
SHOW GRANTS FOR 'root'@'localhost'    -> ERROR 1044 (negado)
SELECT USER()                         -> provix_app@10.10.10.1
```

Nenhum INSERT/CREATE via essa sessão (não gerar GTID 0-101-*).

## Arquivos

- banco-1-k3s: /root/secrets/provix-app-newtier.env (600)
- app-k3s: /root/secrets/provix-app-newtier.env (600)
- SQL temporário de CREATE: gerado 600, executado, shred/rm nos dois bancos
- este modulo (local, sem git)

servidores_de_producao_contatados_neste_prompt=nenhum
aplicacao_redirecionada=nao
deploy_aplicacao=nao
segredo_impresso_no_relatorio=nao
