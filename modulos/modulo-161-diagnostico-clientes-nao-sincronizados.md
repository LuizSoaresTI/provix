# modulo-161 — Diagnóstico: clientes não encontrados (carlos-net / superget)

data=2026-09-22
prompt=PROMPT CC — DIAGNÓSTICO URGENTE (somente leitura)
executado_em=srv-dev (170.233.123.26) → k3s-dev → banco-1-k3s / VPS-BANCO
autorizacao=somente SELECT / SHOW SLAVE STATUS — nenhuma alteração
status=completo — SEM correção aplicada

---

## Resumo executivo

causa_raiz_identificada=replicacao SQL parada no banco-1-k3s desde 2026-09-21 ~11:50-03 (erro GTID 1950) + app-k3s escrevendo via MaxScale no banco-1 enquanto VPS-BANCO continua recebendo escritas (split-brain / divergencia). Nao e falha de importacao MK-Auth isolada dos 3 CPFs.

prioridade=maxima — inconsistencia silenciosa confirmada: clientes existem na VPS-BANCO e nao aparecem no banco que a aplicacao (app-k3s) consulta hoje.

---

## PASSO 1 — Tabela e schema

tabela_clientes_confirmada=`provix_isp_{slug}`.`clients`
padrao_multi_tenant=schemas separados por provedor (nao coluna tenant)
slug_carlosnet_real=carlos-net (nao "carlosnet")
slug_superget=superget
coluna_documento=cpf_cnpj (varchar 18)
soft_delete=via status='cancelled' (UPDATE) — nao existe coluna deleted_at
colunas_origem_migracao=nenhuma
indices_relevantes=PRIMARY(id), idx_clients_cpf_cnpj, idx_clients_status

schemas_presentes=
- provix_isp_bflink
- provix_isp_carlos-net
- provix_isp_hi-digital
- provix_isp_lv-telecom
- provix_isp_mkauth-import-test
- provix_isp_superget

---

## PASSO 2 — Busca no banco-1-k3s (o que a app usa hoje)

app_db_host=10.10.10.1 (MaxScale balanceador-k3s)
app_db_port=4006
backend_namespace=provix-test (app-k3s)
caminho_consulta_diagnostico=SSH banco-1-k3s + docker exec mariadb-newtier (server_id=101)

### Cliente 1 — Antônio Gregório (carlos-net, CPF 736.424.954-00)
cliente_1_antonio_encontrado_banco1_k3s=nao
busca_cpf_exato=0 linhas
busca_cpf_normalizado=0 linhas
busca_nome_aproximado=0 linhas

### Cliente 2 — Thaliane Ketile (carlos-net, CPF reportado 119.940.982-73)
cliente_2_thaliane_encontrado_banco1_k3s=nao
busca_cpf_exato_982=0 linhas
busca_cpf_normalizado_982=0 linhas
busca_nome_aproximado=0 linhas
observacao=no banco-1 tambem nao existe o CPF 119.940.984-73 (valor real na VPS-BANCO)

### Cliente 3 — Leandro Tomas (superget, CPF 119.778.494-23)
cliente_3_leandro_encontrado_banco1_k3s=sim (4 duplicatas criadas hoje)
dados=
| id | name | cpf_cnpj | status | created_at |
|----|------|---------|--------|------------|
| 327 | LEANDRO TOMAS DA SILVA | 119.778.494-23 | active | 2026-09-22 11:25:24 |
| 328 | LEANDRO TOMAS DA SILVA | 119.778.494-23 | active | 2026-09-22 11:26:25 |
| 329 | LEANDRO TOMAS DA SILVA | 119.778.494-23 | active | 2026-09-22 11:27:00 |
| 330 | LEANDRO TOMAS DA SILVA | 119.778.494-23 | active | 2026-09-22 11:27:39 |

observacao_leandro_banco1=cadastros manuais repetidos apos o cutover; esses IDs 327-330 na VPS-BANCO pertencem a OUTRAS pessoas (colisao de AUTO_INCREMENT apos divergencia).

---

## PASSO 3 — Mesma busca na VPS-BANCO (fonte)

### Cliente 1 — Antônio
cliente_1_antonio_encontrado_vps_banco=sim
dados=id=25, name=ANTONIO GREGORIO DO NASCIMENTO, cpf_cnpj=736.424.954-00, status=active, created_at=2026-09-21 21:32:19, updated_at=2026-09-21 21:32:19
contrato_vps=id=19, client_id=25, status=inactive, pppoe_username=613carlosnet

### Cliente 2 — Thaliane
cliente_2_thaliane_encontrado_vps_banco=sim (por nome; CPF reportado pelo Luiz difere 1 digito)
dados=id=24, name=THALIANE KETILE DA SILVA TORRES, cpf_cnpj=119.940.984-73 (nao 119.940.982-73), status=active, created_at=2026-09-21 21:26:09
contrato_vps=id=18, client_id=24, status=inactive, pppoe_username=613carlosnet
observacao_cpf=busca pelo CPF 119.940.982-73 (e digitos 11994098273) retorna vazio na VPS; registro existe com 984 no lugar de 982. Provavel typo na busca do atendente OU typo no cadastro.

### Cliente 3 — Leandro
cliente_3_leandro_encontrado_vps_banco=nao
busca_cpf_exato=0 linhas
busca_cpf_normalizado=0 linhas
busca_nome=apenas homonimos (JOAO MARIA / ERICLESIA TOMAS DA SILVA), sem Leandro

---

## PASSO 4 — Estado da replicação (banco-1-k3s)

replicacao_status_no_momento=Slave_IO_Running=Yes / Slave_SQL_Running=No / Seconds_Behind_Master=NULL

detalhe=
- Master_Host=187.77.238.94 (VPS-BANCO)
- Master_User=repl_newtier_prod
- Last_Errno=1950
- Last_Error=An attempt was made to binlog GTID 0-1-1575 which would create an out-of-order sequence number with existing GTID 0-101-1575, and gtid strict mode is enabled
- gtid_slave_pos=0-1-1574 (travado)
- Gtid_IO_Pos avanca (ex.: 0-1-11667+) — IO recebe, SQL nao aplica
- gtid_binlog_pos local=0-101-1770 (escritas locais do server_id=101)

timeline_monitor (/var/log/provix/replicacao-banco1.log):
- ultimo SAUDAVEL=2026-09-21 11:45:36 (gtid=0-1-1533, seconds_behind=0)
- primeiro PROBLEMA GTID 1950=2026-09-21 11:50:46 — permanece PROBLEMA desde entao (alerta WhatsApp ativo)

sinal_grave=CONFIRMADO — clientes na VPS-BANCO ausentes no banco-1 com IO=Yes e SQL=No (inconsistencia silenciosa para a aplicacao).

referencia_doc_anterior=modulo-143 ja alertava que writes locais no banco-1 com gtid_domain_id=0 quebram a replica (erro 1950).

---

## PASSO 5 — Origem do erro no codigo

origem_do_erro_no_codigo=apps/backend/src/isp/clients/clients.service.ts:193 e :200
mensagem_exata=NotFoundException('Cliente não encontrado')
metodos=findOnePublic (linha 193), findOne (linha 200)
endpoint_principal=GET /api/isp/clients/:id (clients.controller.ts:38-40)
fluxo=abrir ficha do cliente por ID (tela de clientes / deep-link)

busca_global=
- GET /api/isp/search?q=... (search.controller.ts) → ClientsService.globalSearch
- nao lanca "Cliente não encontrado"; retorna [] se vazio
- normaliza CPF (remove . - / espaco) para igualdade exata

check_cpf=
- GET /api/isp/clients/check-cpf?cpf=... → retorna { exists: false } se nao achar

query_bate_direto_no_banco_ou_cache=direto
detalhe_cache=nenhum Redis/Elasticsearch no backend; TypeORM/DataSource → MaxScale 10.10.10.1:4006 → banco-1/banco-2

observacao_fluxo_atendente=se o Luiz buscou por CPF na busca global e nao achou Antonio/Thaliane, o sintoma e lista vazia (nao a string "Cliente não encontrado"). A mensagem literal aparece ao abrir /clients/:id inexistente no schema do provedor logado.

---

## PASSO 6 — Dimensao do problema (contagens)

### clients COUNT(*) / MAX(id)

| schema | VPS-BANCO cnt/max_id | banco-1 cnt/max_id | diff |
|--------|----------------------|--------------------|------|
| provix_isp_bflink | 3 / 3 | 3 / 3 | nenhum |
| provix_isp_carlos-net | 25 / 25 | 22 / 22 | VPS+3 |
| provix_isp_hi-digital | 607 / 607 | 609 / 609 | B1+2 (escritas locais 22/09) |
| provix_isp_lv-telecom | 0 / NULL | 0 / NULL | nenhum |
| provix_isp_mkauth-import-test | 1768 / 7081 | 1768 / 7081 | nenhum |
| provix_isp_superget | 337 / 337 | 332 / 332 (no momento do export) | divergente + colisao ID |

contagem_clientes_carlosnet_vps_banco=25
contagem_clientes_carlosnet_banco1_k3s=22
contagem_clientes_superget_vps_banco=337
contagem_clientes_superget_banco1_k3s=332 (variando com inserts locais durante o diagnostico)

diferenca_de_contagem_confirmada=sim
provedores_com_diferenca=carlos-net, superget, hi-digital

### carlos-net — so na VPS (ausentes no banco-1)

| id | cpf_cnpj | name | created_at |
|----|----------|------|------------|
| 23 | 043.545.854-05 | ERINALDO BATISTA CARDOSO | 2026-09-21 19:11:43 |
| 24 | 119.940.984-73 | THALIANE KETILE DA SILVA TORRES | 2026-09-21 21:26:09 |
| 25 | 736.424.954-00 | ANTONIO GREGORIO DO NASCIMENTO | 2026-09-21 21:32:19 |

contratos_carlos_ausentes_no_b1=3 (ids 17,18,19 na VPS; contracts cnt VPS=19 vs B1=16)

### superget — so na VPS (ids 333-337)

| id | cpf_cnpj | name | created_at |
|----|----------|------|------------|
| 333 | 048.753.364-03 | FRANCISCA SUELI CARVALHO SILVA | 2026-09-21 20:02:02 |
| 334 | 498.290.094-91 | FRANCISCA DILZA TOMAZ | 2026-09-21 20:08:22 |
| 335 | 136.113.594-83 | GABRIEL FERNANDO ALMEIDA MARQUES | 2026-09-21 20:17:43 |
| 336 | 089.859.904-03 | MARIA DE FATIMA CASSIANO | 2026-09-21 20:23:50 |
| 337 | 707.525.494-48 | BARBARA GABRYELA SILVA DO NASCIMENTO | 2026-09-21 20:32:04 |

### superget — colisao de ID (mesmo id, pessoas diferentes)

| id | VPS-BANCO | banco-1-k3s |
|----|-----------|-------------|
| 327 | FRANCISCA MATIAS DA SILVA CRUZ (663.717.084-49) | LEANDRO TOMAS DA SILVA (119.778.494-23) x4 em 327-330 |
| 328 | FRANCISCA DE PAULA DA SILVA RIBEIRO | (Leandro dup) |
| 329 | FRANCISCA MARIA DA SILVA | (Leandro dup) |
| 330 | FRANCISCO PEDRO RIBEIRO | (Leandro dup) |
| 331 | FRANCISCO MARCIO DA SILVA | Paola Nobre de Sousa |
| 332 | FRANCISCO ROBSON DE OLIVEIRA | Paola Nobre de Sousa |

impacto_colisao=se a SQL thread for reiniciada sem reconciliacao, INSERT da VPS com PK ja usada no B1 falhara; dados atuais da app para esses IDs nao sao os da fonte.

### contratos / faturas (amostra)

| tabela | VPS | banco-1 |
|--------|-----|---------|
| carlos-net.contracts | 19 | 16 |
| superget.contracts | 347 | 336 |
| hi-digital.contracts | 622 | 622 |
| carlos-net.invoices | 159 | 158 |
| superget.invoices | 4617 | 4471 |

outros_provedores_com_diferenca_contagem=hi-digital (clients +2 no B1 por inserts locais 22/09; ids 1-607 batem); bflink e mkauth-import-test e lv-telecom sem diferenca de contagem de clients neste momento

---

## Causa raiz (conclusao)

causa_raiz_identificada=Slave_SQL_Running=No no banco-1 desde 2026-09-21 11:50-03 por colisao GTID 0-1-1575 vs 0-101-1575 (gtid_strict_mode), causada por escritas locais no banco-1 (server_id=101, mesmo gtid_domain_id=0 da producao) enquanto ele ainda e replica da VPS-BANCO. Apos o cutover DNS, app-k3s usa MaxScale→banco-1; VPS-BANCO continua a receber escritas (VPS-APP ou outros caminhos). Resultado: Antonio/Thaliane/Erinaldo + 5 clientes superget existem so na fonte; Leandro nunca existiu na fonte e foi cadastrado so no B1 gerando duplicatas e colisao de IDs; contagens e contratos/faturas tambem divergem.

hipoteses_descartadas=
- importacao MK-Auth incompleta isolada dos 3 casos: Antonio/Thaliane ESTÃO na VPS; problema e sync pos-cutover
- soft-delete: status=active nos ausentes
- slug errado na query: schema correto e carlos-net
- cache intermediario: inexistente

hipotese_secundaria_thaliane=CPF digitado pelo atendente (982) != CPF gravado (984) — mesmo com sync ok, busca exata pelo CPF reportado falharia

---

## O que NAO foi feito (conforme prompt)

correcao_aplicada=nao
start_slave=nao
resync=nao
insert_update_delete=nao
promocao_banco1=nao

---

## Recomendacao para Luiz / Carlos / Claude (plano futuro — fora deste prompt)

1. Tratar como incidente de divergencia pos-cutover, nao como "3 clientes faltando na importacao".
2. Parar escritas duplas: decidir fonte unica de verdade (promover banco-1 OU apontar app de volta a VPS-BANCO) antes de qualquer START SLAVE.
3. Reconciliar dados: listar ausentes VPS→B1 e colisoes de PK; nao simplesmente START SLAVE.
4. Casos urgentes atendimento: Antonio id=25 e Thaliane id=24 (CPF 984) so na VPS; Leandro so no B1 (ids 327-330 duplicados) — decidir merge manual apos plano de reconciliacao.
5. Revisar gtid_domain_id / read_only na replica (ja documentado no modulo-143).

---

## Servidores contatados

servidores_de_producao_contatados=VPS-BANCO (leitura via leitura_integridade@k3s-dev) e banco-1-k3s (SHOW SLAVE STATUS + SELECT via docker) — so leitura
servidores_auxiliares=k3s-dev, app-k3s (leitura de secret DB_HOST/DB_PORT)
desvios=nenhum comando de escrita; contagem superget no B1 oscilou durante o diagnostico por inserts locais de usuarios (Paola etc.)

---

*modulo-161 — diagnostico somente leitura — 2026-09-22*
