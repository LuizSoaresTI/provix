# Módulo 144 — Reconciliação do par newtier após o teste de failover (PROMPT I)

STATUS: concluído — topologia restaurada ao estado pós-H2-B2. banco-1-k3s é réplica ao vivo da VPS-BANCO e fonte da cadeia para banco-2-k3s. MaxScale reconhece banco-1 como Master (Slave of External Server) e banco-2 como Slave. auto_failover/auto_rejoin DESLIGADOS até o corte de produção.

data=2026-09-21
git=nao (modulos/*.md fica local)
referencia=modulo-142 (cadeia viva), modulo-143 (MaxScale + teste de failover que divergiu o par)

## Problema herdado do PROMPT I

O failover automático promoveu banco-2-k3s corretamente, mas auto_rejoin NÃO redirecionou banco-1-k3s para replicar de banco-2-k3s. Causa: banco-1 manteve no master.info a configuração de réplica da VPS-BANCO e, ao voltar, reconectou sozinho na fonte externa. O MaxScale (com auto_rejoin=true) não trata bem uma réplica cuja fonte é um master externo fora do cluster monitorado — não "desvia" essa conexão para o novo primário do cluster.

Resultado imediato após o teste:
- banco-1-k3s: réplica saudável da produção, Gtid_IO_Pos=0-1-45 (fonte da verdade)
- banco-2-k3s: "Master" no MaxScale, tentando replicar da VPS-BANCO com usuario interno repl_newtier (errado; o usuario de producao é repl_newtier_prod e o firewall so libera o IP do banco-1). Gtid_IO_Pos=0-1-42, Last_IO_Error=connection timed out
- Par divergido; não era mais réplica ao vivo confiável

## Correção aplicada (PROMPT J, k3s-dev)

1. Backup /etc/maxscale.cnf.bak-prompt-j. auto_failover=false, auto_rejoin=false em [MariaDB-Monitor]. systemctl restart maxscale. Confirmado nos parâmetros do monitor.
2. STOP SLAVE no banco-2-k3s (parou a tentativa falha contra 187.77.238.94). Slave_IO_Running=No, Slave_SQL_Running=No. Demorou ~34s porque o IO thread estava em connect() até timeout TCP.
3. Binlog do banco-1 ainda tinha os eventos: mysql-bin.000002 contém BEGIN GTID 0-1-42 (e 0-1-39..41); mysql-bin.000003 Gtid_list=[0-1-42] e eventos 0-1-43 em diante. Nada purgado.
4. CHANGE MASTER TO MASTER_HOST=10.10.10.2, MASTER_USER=repl_newtier, MASTER_USE_GTID=slave_pos (gtid_slave_pos permaneceu 0-1-42). START SLAVE. Catch-up até Gtid_IO_Pos igual ao banco-1 (0-1-50 no momento da reconexão; 0-1-52 na validação final). Slave_IO=Yes, Slave_SQL=Yes, Seconds_Behind_Master=0.
5. MaxScale reclassificou sozinho, sem segundo restart e sem reset-replication: banco-1-k3s = Master, Running, Slave of External Server; banco-2-k3s = Slave, Running. GTID 0-1-52 nos dois.
6. provix_core.providers (6 slugs, ids e timestamps) idêntico nos dois hosts. banco-1 continua Slave_IO/SQL=Yes, Seconds_Behind_Master=0, Master_Host=187.77.238.94.

## Decisão: auto_failover / auto_rejoin ficam DESLIGADOS até o corte

Enquanto banco-1-k3s for réplica da VPS-BANCO (fase pré-corte):
- failover automático promove banco-2 sem vínculo real de produção
- auto_rejoin não redireciona quem já replica de fonte externa (master.info da produção persiste)
- writes locais no banco-1 geram GTID 0-101-* no mesmo domain_id=0 da produção e quebram o SQL thread (modulo-143)

Quando o corte tornar banco-1 ou banco-2 primário independente (sem master externo), religar auto_failover=true e auto_rejoin=true fará sentido como HA clássico. Isso é prompt futuro com autorização separada.

## Estado final

```
VPS-BANCO 187.77.238.94
    -> banco-1-k3s 10.10.10.2 (server_id=101, réplica produção + "Master" do cluster MaxScale)
        -> banco-2-k3s 10.10.10.4 (server_id=102, Slave do cluster)
MaxScale 10.10.10.1:4006  auto_failover=false  auto_rejoin=false
```

servidores_de_producao_contatados_neste_prompt=nenhum
aplicacao_redirecionada=nao
