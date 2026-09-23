# Diagnostico + Correcao: carlos-net offline / FreeRADIUS vs app-k3s — 2026-09-22

STATUS: **corrigido** (PROMPT HH — AUTORIZADO_POR=Luiz)

URL: https://app.provixisp.com.br/clientes/3/contratos/2
contrato=2 client_id=3 login=38carlosnet nas=radius_nas host=170.233.122.250

## Veredito final

A NE20 sempre falou com `freeradius-carlos-net` (UDP 11812/11813). O accounting falhava porque o SQL module apontava para a VPS-BANCO (`187.77.238.94`) em `read_only=ON` (erro 1290). O app-k3s le `radacct` no banco-1 via MaxScale (`10.10.10.1:4006`).

PROMPT HH: VM FreeRADIUS entrou na malha WireGuard `10.10.10.0/24` como `10.10.10.6`; SQL modules de **carlos-net** e **bflink** repontados para MaxScale; accounting volta a gravar; `38carlosnet` com `is_online=1`.

## Provedores afetados e corrigidos

| Container | SQL antes | SQL depois | Status |
|-----------|-----------|------------|--------|
| freeradius-carlos-net | 187.77.238.94:3306 login=provix | 10.10.10.1:4006 login=provix | corrigido |
| freeradius-bflink | 187.77.238.94:3306 login=provix | 10.10.10.1:4006 login=provix | corrigido |

Nenhum outro container FreeRADIUS na VM `.29`.

## O que foi feito (PROMPT HH)

1. Malha WG: chave nova na VM FreeRADIUS; peer `10.10.10.6` adicionado nos 5 nos existentes (backup `wg0.conf.bak-prompt-hh`); UFW 51820; handshakes ok.
2. MaxScale `4006/tcp from 10.10.10.0/24` ja cobria o novo peer — regra nova nao criada.
3. Credencial: reutilizada `provix@10.10.10.%` (senha `PROVIX_DB_PASSWORD` do newtier). Nao criou user novo. A senha antiga do SQL (VPS-BANCO) era diferente.
4. SQL module: `server/port/password` em mods-enabled + mods-available (carlos-net e bflink).
5. Backup SQL movido para `/opt/freeradius-containers/backups-prompt-hh/` (fora de mods-enabled — `.bak` dentro de mods-enabled causa Duplicate module e crash-loop).
6. Apos `docker restart`, IPs Docker trocaram; `docker-user-portainer-restrict.sh` reconciliou DOCKER-USER.

## Evidencias pos-correcao (key=value)

```
vm_freeradius_wg_ip=10.10.10.6
vm_freeradius_pubkey=yg44i8cIU1sE/7jbtfAhiMtbBykcoEXpPBe6Nk1z9VY=
handshake_wireguard_ok=sim
maxscale_4006_cidr_10_10_10_0_24=sim (regra existente)
credencial=provix@10.10.10.% (existente)
sql_carlos=10.10.10.1:4006
sql_bflink=10.10.10.1:4006
accounting_response_ok=sim (tcpdump Request+Response)
radacct_38_acctupdatetime=2026-09-22 16:42:39
is_online_38carlosnet=1
online_usernames=38carlosnet,602carlosnet,604carlosnet,608carlosnet
read_only_error_apos_ready=nao
malha_original_ping_ok=sim (10.10.10.1..5 + .6)
vps_banco_read_only_inalterado=sim
```

## Cadeia corrigida

```
NE20 170.233.122.250
  --UDP 11812/11813--> freeradius-carlos-net @ 170.233.123.29
                         |
                         +--SQL RW--> MaxScale 10.10.10.1:4006 --> banco-1 (via WG 10.10.10.6)

app-k3s backend
  --WG--> MaxScale 10.10.10.1:4006 --> le radacct fresco --> is_online=true
```

## Desvios / observacoes

1. VPS-APP hub MikroTik (`10.50.0.0/16`) **nao** foi alterado — malha correta e a full-mesh `10.10.10.0/24`.
2. Crash-loop inicial: backup `.bak` em `mods-enabled/` — FreeRADIUS carrega todos os arquivos do diretorio.
3. Apos restart, reconciliar DOCKER-USER e obrigatorio (IPs Docker mudam).
4. `Event-Timestamp` da NE20 fica ~2.5h atras de `NOW()` do MariaDB; ainda cabe na janela anti-fantasma de 3h.

## Arquivos / hosts

hosts_alterados=170.233.123.29 (FreeRADIUS), k3s-dev, balanceador-k3s, banco-1-k3s, app-k3s, banco-2-k3s
codigo_aplicacao_alterado=nao
vps_banco_read_only=inalterado (ON)
