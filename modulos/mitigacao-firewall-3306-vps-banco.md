# Mitigacao UFW 3306 na VPS-BANCO (nao aplicada neste prompt)

data=2026-09-21
aviso=Diagnostico feito. Nenhuma regra de firewall alterada. Motivo: FreeRADIUS (170.233.123.29) usa MariaDB remoto na 3306 em producao (provix_radius), com sessoes ativas. Bloquear so para VPS-APP quebraria RADIUS.

## Contexto

senha_usuario_provix_exposta_no_git=sim (ainda valida no MariaDB de producao — C1)
rotacao=nao autorizada neste prompt (Luiz: depois da migracao Docker)
objetivo_proposto=3306 so da VPS-APP 187.77.237.188

## Passo 1 (somente leitura)

ufw=active default deny incoming / allow outgoing
regras_3306_antes:
- [2] 3306 ALLOW IN 187.77.237.188 (VPS-APP)
- [5] 3306/tcp ALLOW IN 170.233.123.29 (FreeRADIUS)
- [6] 3306/tcp ALLOW IN 170.233.123.26 (srv-dev Cursor)
outras_portas_nao_mexidas=[1] 22 Anywhere; [3] 80 170.233.121.64; [4] 443 170.233.121.64; [7] 22 v6 Anywhere

bind_address=0.0.0.0 ( /etc/mysql/mariadb.conf.d/50-server.cnf )
porta=3306

backup_srv_dev=/root/backup-provix/bin/backup-provix.sh
backup_acesso=SSH root@187.77.238.94 + mariadb-dump local (sem -h, socket local). Nao usa 3306 remoto.
backup_precisa_3306=nao

sessoes_ativas_3306_no_momento:
- 187.77.237.188 (VPS-APP, hostname srv1769993.hstgr.cloud) user=provix db=provix_core — 4 conexoes
- 170.233.123.29 (FreeRADIUS) user=provix db=provix_radius — 4 conexoes
- 170.233.123.26 (srv-dev) — regra UFW existe, nenhuma sessao estabelecida neste instante

## Decisao

parou=sim (regra 2.2 do prompt)
regra_aplicada=nao
producao_alterada=nao
freeradius_tocado=nao

observacao=Para mitigar a senha sem quebrar RADIUS, a allow-list da 3306 precisaria incluir VPS-APP e 170.233.123.29, e so entao remover o srv-dev se Luiz confirmar que Cursor nao precisa de 3306 direto. Aguardar confirmacao.

## Arquivos

nenhum arquivo de firewall alterado
este md=local, gitignored
