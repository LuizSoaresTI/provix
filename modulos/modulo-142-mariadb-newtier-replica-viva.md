# Módulo 142 — MariaDB newtier: réplica ao vivo da produção (cadeia VPS-BANCO → banco-1-k3s → banco-2-k3s)

STATUS: ativo — conversão do par standalone vazio (modulo-141 / PROMPT H2) em réplica ao vivo da VPS-BANCO. Executado no k3s-dev (PROMPT H2-B2), com material de produção preparado no srv-dev (PROMPT H2-B1). NÃO é corte: nenhuma aplicação aponta para este par; banco-1-k3s NÃO foi promovido a primário.

data=2026-09-21
git=nao (modulos/*.md fica local)
referencia_historico=modulo-141-mariadb-newtier.md (par standalone inicial, server_id=1/2, schemas vazios)

## Cadeia de replicação

```
VPS-BANCO 187.77.238.94 (producao, server_id=1, gtid_domain_id=0, MariaDB 11.8.6)
    |
    |  usuario repl_newtier_prod@IP_publico_banco-1 (2.25.198.121)
    |  porta 3306, regra UFW TEMPORARIA na VPS-BANCO (criada no H2-B1; removivel apos o corte futuro)
    v
banco-1-k3s 2.25.198.121 / wg 10.10.10.2 (server_id=101, gtid_domain_id=0)
    |
    |  usuario repl_newtier@10.10.10.4  (grant ja existente no modulo-141)
    |  10.10.10.2:3306 via WireGuard
    v
banco-2-k3s 45.169.83.187 / wg 10.10.10.4 (server_id=102, gtid_domain_id=0)
```

log_slave_updates=ON no banco-1-k3s (obrigatorio para a cadeia).

## server_id / gtid_domain_id

Valores de producao lidos do material H2-B1 (gtid-position.txt): gtid_binlog_pos da VPS-BANCO no dump = 0-1-9 (formato MariaDB domain_id-server_id-sequence). Confirmado depois pelo SHOW SLAVE STATUS do banco-1 (Master_Server_Id=1).

| Host | server_id antigo (mod 141) | server_id final | gtid_domain_id |
|------|----------------------------|-----------------|----------------|
| VPS-BANCO (producao) | 1 | 1 (inalterado neste prompt) | 0 |
| banco-1-k3s | 1 (colisao com producao) | 101 | 0 (igual a producao) |
| banco-2-k3s | 2 | 102 | 0 (igual a producao) |

Arquivo alterado nos dois hosts: /opt/mariadb-newtier/config/99-custom.cnf (backup 99-custom.cnf.bak-h2b2). gtid_domain_id nao precisou ser escrito no cnf: ja era 0 por padrao. Containers reiniciados e healthy antes de continuar.

## O que foi feito (H2-B2 no k3s-dev)

1. Material H2-B1 conferido em /root/newtier-handoff/ (k3s-dev):
   - snapshot-newtier-20260921-050424.sql.gz (md5=5af4d02dd30608d50d0472288669f864, 250959396 bytes)
   - gtid-position.txt (md5=c036092f365eadd14b60578c144c9521) — posicao 0-1-9
   - repl-prod.env (md5=7ac61895a059ba1eac1bdcaf5fe3d611) — so a chave REPL_PROD_PASSWORD; valor nunca impresso
2. Schemas provix_core e provix_radius reconfirmados VAZIOS (0 tabelas) nos dois hosts; STOP SLAVE no banco-2; DROP DATABASE dos dois schemas vazios nos dois hosts.
3. Snapshot de producao copiado para banco-1-k3s e importado. O dump H2-B1 era completo (incluia mysql, phpmyadmin e todos os provix_*). O schema mysql de producao foi EXCLUIDO na importacao para nao sobrescrever root/healthcheck/repl_newtier/provix locais. Schemas de aplicacao importados: phpmyadmin, provix_core, provix_isp_bflink, provix_isp_carlos-net, provix_isp_hi-digital, provix_isp_lv-telecom, provix_isp_mkauth-import-test, provix_isp_superget, provix_radius.
4. Usuario provix@10.10.10.% reconfirmado/regravado com senha de /root/secrets/mariadb-newtier.env (PROVIX_DB_PASSWORD). Grants: ALL em provix_core.*, provix_radius.*, provix_isp_%.*.
5. REPL_PROD_PASSWORD acrescentado a /root/secrets/mariadb-newtier.env do banco-1-k3s (chaves antigas preservadas; permissao 600). Nao copiado para o banco-2.
6. Importacao gerou GTIDs locais 0-101-* no mesmo domain_id=0, o que impedia SET GLOBAL gtid_slave_pos='0-1-9' (erro 1947). RESET MASTER no banco-1 (so limpa binlog; dados intactos: 359 tabelas provix_*). Depois: SET gtid_slave_pos='0-1-9'; CHANGE MASTER TO MASTER_HOST='187.77.238.94', MASTER_USER='repl_newtier_prod', MASTER_USE_GTID=slave_pos; START SLAVE.
7. banco-1 replicando da producao: Slave_IO_Running=Yes, Slave_SQL_Running=Yes, Seconds_Behind_Master=0, Gtid_IO_Pos avançou de 0-1-9 (dump) para 0-1-22 na checagem final (eventos reais de producao aplicados).
8. Cadeia banco-2: dump local do banco-1 (gtid_slave_pos comentado 0-1-18, GTID estavel durante o dump), import no banco-2, RESET MASTER pelo mesmo motivo de domain GTID, SET gtid_slave_pos='0-1-18', CHANGE MASTER TO MASTER_HOST='10.10.10.2', MASTER_USER='repl_newtier', MASTER_USE_GTID=slave_pos; START SLAVE.
9. banco-2 replicando do banco-1: Slave_IO_Running=Yes, Slave_SQL_Running=Yes, Seconds_Behind_Master=0, Gtid_IO_Pos=0-1-22 na checagem final (eventos 0-1-19..22 chegaram via cadeia).

## Validacao com dado real

Tabela pequena/baixa frequencia: provix_core.providers (6 linhas).

Snapshot H2-B1 e banco-1-k3s (e banco-2 apos import) tem os mesmos 6 slugs, mesmos ids e mesmos created_at/updated_at:

- bflink 2026-05-31 18:44:01 / 2026-08-17 03:18:26
- hi-digital 2026-07-05 03:01:20 / 2026-07-06 23:14:31
- carlos-net 2026-08-19 21:18:05 / 2026-08-28 21:26:17
- superget 2026-06-06 15:19:36 / 2026-07-04 14:32:35
- mkauth-import-test 2026-06-28 04:25:07 / 2026-06-28 15:22:28
- lv-telecom 2026-06-29 02:12:31 / 2026-06-29 02:12:31

Propagacao ao vivo: apos o dump de producao (0-1-9) o banco-1 aplicou eventos ate 0-1-22; o banco-2, posicionado em 0-1-18, aplicou 0-1-19..22. Nao foi observado um cadastro de cliente nominado durante a janela; a prova de propagacao sao esses GTIDs de producao nos dois niveis.

## Firewall temporario na producao

Regra UFW 3306 na VPS-BANCO liberando o IP publico do banco-1-k3s (2.25.198.121) foi criada no H2-B1 (srv-dev). O H2-B2 NAO tocou a VPS-BANCO. A regra e TEMPORARIA e deve ser removida apos o corte futuro (prompt separado, com autorizacao).

## O que este prompt NAO fez

- Nao promoveu banco-1-k3s a primario.
- Nao redirecionou VPS-APP, FreeRADIUS, nem qualquer aplicacao para o novo par.
- Nao acessou VPS-BANCO, VPS-APP nem FreeRADIUS a partir do k3s-dev.
- Nao rotacionou senhas.

## Limpeza de material sensivel

- /root/newtier-handoff/ apagado no k3s-dev (snapshot + gtid-position.txt + repl-prod.env).
- Copias do dump em /root/snapshot-*.sql.gz apagadas no banco-1-k3s e no banco-2-k3s.
- Senha de replicacao de producao permanece so em /root/secrets/mariadb-newtier.env do banco-1-k3s (chave REPL_PROD_PASSWORD) e no master.info interno do MariaDB. Nunca foi impressa.

## Status final (H2-B2)

banco1_replicando_de_producao=sim (Slave_IO_Running=Yes Slave_SQL_Running=Yes Seconds_Behind_Master=0 Gtid_IO_Pos=0-1-22 Master_Host=187.77.238.94)
banco2_replicando_de_banco1=sim (Slave_IO_Running=Yes Slave_SQL_Running=Yes Seconds_Behind_Master=0 Gtid_IO_Pos=0-1-22 Master_Host=10.10.10.2)
server_id_final=101 e 102
gtid_domain_id_final=0
servidores_de_producao_contatados_neste_prompt=nenhum
