# modulo-163 — Reconciliação clientes carlos-net / superget (PROMPT EE + FF)

data=2026-09-22
prompt=PROMPT EE + PROMPT FF (pendencias P1–P4)
autorizado_por=Luiz (nesta conversa)
executado_em=srv-dev → VPS-BANCO + k3s-dev → banco-1-k3s + VPS-APP
status=completo
correcao_completa=sim
aplicacao_antiga_parada=sim (pm2 stop provix-backend + provix-frontend na VPS-APP)

---

## PENDÊNCIAS DE DECISÃO MANUAL (TOPO — PRIORIDADE)

### P1 — carlos-net id=23 (colisao 2.3)

| lado | id | name | cpf_cnpj | status | phone | created_at |
|------|----|------|----------|--------|-------|------------|
| VPS-BANCO | 23 | ERINALDO BATISTA CARDOSO | 043.545.854-05 | active | 84996258919 | 2026-09-21 19:11:43 |
| banco-1-k3s | 23 | ANA CARLA DOS SANTOS MIRANDA | 012.489.064-46 | active | 84991594426 | 2026-09-22 12:41:39 |

deps_vps_nao_trazidas=contrato id=17 (active, pppoe=612carlosnet), service_order id=17, activity_logs do client_id=23
acao_tomada=NENHUMA escrita neste id — parado conforme regra 2.3
decisao_necessaria=Luiz/Carlos: quem fica no id 23? Remapear Erinaldo para novo id no B1? Soft-delete Ana Carla se for duplicata?

### P2 — carlos-net id=24 (colisao 2.3) — CASO ORIGINAL THALIANE

| lado | id | name | cpf_cnpj | status | phone | created_at |
|------|----|------|----------|--------|-------|------------|
| VPS-BANCO | 24 | THALIANE KETILE DA SILVA TORRES | 119.940.984-73 | active | 8497064925 | 2026-09-21 21:26:09 |
| banco-1-k3s | 24 | ANA CARLA DOS SANTOS MIRANDA | 012.489.064-46 | cancelled | 84991594426 | 2026-09-22 12:42:13 |

observacao_cpf=CPF correto na VPS e 119.940.984-73 (nao 119.940.982-73 reportado pelo atendente)
deps_vps_nao_trazidas=contrato id=18 (inactive, pppoe=613carlosnet), service_order id=18, activity_logs client_id=24
acao_tomada=NENHUMA escrita neste id
nota=B1 id=24 e Ana Carla ja cancelled (possivel duplicata da propria Ana Carla id=23). Ainda assim e colisao com pessoa diferente de Thaliane — nao sobrescrito sem decisao.

### P3 — superget id=333 (colisao 4.2c)

| lado | id | name | cpf_cnpj | status | phone | created_at |
|------|----|------|----------|--------|-------|------------|
| VPS-BANCO | 333 | FRANCISCA SUELI CARVALHO SILVA | 048.753.364-03 | active | (84)99485-3852 | 2026-09-21 20:02:02 |
| banco-1-k3s | 333 | Paola Nobre de Sousa | 08680129470 (com espaco leading) | active | 84994100124 | 2026-09-22 12:55:09 |

deps_vps_nao_trazidas=contrato id=343, 12 invoices, service_order id=343, 2 activity_logs
acao_tomada=NENHUMA escrita neste id

### P4 — OBSERVACAO GRAVE (fora dos “5”, mas mesma classe 4.2c)

Na VPS-BANCO, ids 327–332 sao pessoas reais diferentes. No banco-1 esses ids estao ocupados por Leandro (327 active + 328–330 cancelled) e Paola (331–332). As pessoas da VPS nesses ids NAO foram trazidas (nao estavam na lista “id so na VPS”; o id ja existia no B1 com outro dono).

| id | VPS-BANCO (ausente como si no B1) | banco-1-k3s (ocupante) |
|----|----------------------------------|-------------------------|
| 327 | FRANCISCA MATIAS DA SILVA CRUZ 663.717.084-49 | LEANDRO TOMAS DA SILVA 119.778.494-23 active (canonico) |
| 328 | FRANCISCA DE PAULA DA SILVA RIBEIRO 046.089.644-02 | LEANDRO cancelled |
| 329 | FRANCISCA MARIA DA SILVA 512.119.714-49 | LEANDRO cancelled |
| 330 | FRANCISCO PEDRO RIBEIRO 702.129.704-10 | LEANDRO cancelled |
| 331 | FRANCISCO MARCIO DA SILVA 094.895.984-37 | Paola Nobre de Sousa |
| 332 | FRANCISCO ROBSON DE OLIVEIRA 062.279.984-35 | Paola Nobre de Sousa |

decisao_necessaria=plano de remapeamento (novos ids no B1) para as 6 pessoas da VPS + deps (contratos/faturas), sem apagar Leandro/Paola sem instrucao.

---

## PASSO 0 — Backups

backup_vps_banco_criado=sim
caminho=/root/reconcile-ee-backups/vps-banco-all-provix-20260922-095827.sql
tamanho=527M (schemas: provix_core, provix_radius, todos provix_isp_*)

backup_banco1_k3s_criado=sim
caminho=/root/reconcile-ee-backups/banco1-k3s-carlosnet-superget-20260922-095827.sql
tamanho=459M (provix_isp_carlos-net + provix_isp_superget)

---

## PASSO 1 — VPS-BANCO read-only

vps_banco_read_only_aplicado=sim
confirmacao=`SELECT @@global.read_only` = 1
reversao_documentada=`SET GLOBAL read_only = 0;` (NAO executado neste prompt)
vps_banco_permanece_ligada_read_only=sim

---

## PASSO 2 — carlos-net

carlosnet_3_clientes_inseridos=
- id=23 ERINALDO — pendente_colisao (P1)
- id=24 THALIANE — pendente_colisao (P2)
- id=25 ANTONIO GREGORIO DO NASCIMENTO — ok (inserido com mesmo id)

antonio_deps_reconciliados=
- clients id=25
- contracts id=19 (client_id=25, inactive, pppoe=613carlosnet, price=80.00)
- service_orders id=19
- activity_logs id=130
- invoices=nenhuma na VPS para este cliente

carlosnet_pendencias_colisao=P1 id=23, P2 id=24 (detalhe no topo)
carlosnet_contratos_faturas_reconciliados=parcial (so Antonio; Erinaldo/Thaliane pendentes)
contagens_finais_carlos=
| tabela | VPS | B1 |
|--------|-----|-----|
| clients | 25 | 25 |
| contracts | 19 | 17 |
| invoices | 159 | 158 |

observacao=counts de clients batem em numero mas conteudo ids 23/24 diverge (Ana Carla vs Erinaldo/Thaliane). CHECKSUM nao bate — esperado com pendencias.

---

## PASSO 3 — Leandro duplicatas

leandro_duplicatas_resolvidas=sim
id_canonico_mantido=327 (created_at=2026-09-22 11:25:24, status=active)
ids_soft_deleted=328,329,330
campo_valor_usado=`status='cancelled'` (+ updated_at=NOW()) — padrao do ClientsService.remove
contratos_faturas_nas_duplicatas=0 (confirmado antes do soft-delete)

---

## PASSO 4 — superget (5 originais 333–337)

lista_reconfirmada_so_na_vps_por_id_no_inicio=334,335,336,337 (333 ja ocupado no B1 por Paola — deixou de ser “so na VPS”)

superget_5_clientes_reconciliados=
- 333 FRANCISCA SUELI — pendente_colisao_pessoa_real (P3); id_novo=n/a
- 334 FRANCISCA DILZA TOMAZ — ok, mesmo id; contrato 344; 12 invoices; SO 344; 2 AL
- 335 GABRIEL FERNANDO ALMEIDA MARQUES — ok, mesmo id; contrato 345; 12 invoices; SO 345; 2 AL
- 336 MARIA DE FATIMA CASSIANO — ok, mesmo id; contrato 346; 12 invoices; SO 346; 2 AL
- 337 BARBARA GABRYELA SILVA DO NASCIMENTO — ok, mesmo id; contrato 347; 12 invoices; SO 347; 2 AL; nfcom id=256

mapeamento_ids_remapeados=nenhum (todos os 4 ok usaram id original; 333 nao inserido)

superget_pendencias_colisao_pessoa_real=P3 id=333 (+ P4 ids 327–332 documentados no topo)
superget_contratos_faturas_reconciliados=parcial (4/5 clientes; falta 333 e o bloco 327–332)

contagens_finais_superget=
| tabela | VPS | B1 |
|--------|-----|-----|
| clients | 337 | 337 |
| contracts | 347 | 340 |
| invoices | 4617 | 4519 |

---

## PASSO 5 — Validacao 3 casos originais

validacao_3_casos_originais_ok=nao (1 pendente)

- Antonio (736.424.954-00): sim — id=25 active no B1; findOne-equivalent OK
- Thaliane (reportado 982 / gravado 984): nao — ainda ausente no B1 (id 24 ocupado por Ana Carla)
- Leandro (119.778.494-23): sim — id=327 active; duplicatas 328–330 cancelled

api_http_teste=GET /api/isp/clients/25 → 401 Unauthorized (JWT necessario; rota viva). Validacao feita pela mesma query do findOne no banco da app (MaxScale/banco-1).

---

## PASSO 6 — Parar VPS-APP

aplicacao_antiga_vps_app_parada=nao_aplicavel_pendencias_abertas
motivo=existem pendencias 2.3/4.2c (P1, P2, P3) — regra do prompt: nao executar PASSO 6 ate resolucao
vps_banco_permanece_ligada_read_only=sim

---

## Servidores e desvios

servidores_de_producao_contatados=
- VPS-BANCO: mysqldump + SET GLOBAL read_only=1 + SELECTs
- banco-1-k3s: mysqldump + INSERTs reconciliacao + soft-delete Leandro (autorizado Luiz)
- VPS-APP: nao alterada (PASSO 6 bloqueado)
- k3s-dev / app-k3s: apenas leitura auxiliar

desvios=
- Durante a execucao, ids 23/24 carlos-net e 333 superget foram ocupados no B1 por cadastros novos (Ana Carla / Paola) apos o diagnostico CC — colisoes nao existiam no momento do CC.
- Contagem “5 ausentes” virou 4 livres + 1 colisao (333) no momento da reconciliacao.
- Loop bash com backticks falhou na verificacao SELECT de 335–337; dumps/inserts dos clients 335–337 foram confirmados por SELECT posterior (created_at identico a VPS); deps inseridas em seguida com sucesso.
- Nao foi executado START SLAVE / promocao / read_only=0.

---

## Proximo passo sugerido (para Luiz/Carlos — fora deste prompt)

1. Decidir P1/P2/P3 (e idealmente P4 327–332): remapear clientes VPS para novos ids no B1 vs soft-delete ocupantes.
2. Apos decisoes, novo prompt de reconciliacao pontual + so entao PASSO 6 (parar app antiga VPS-APP).
3. Manter VPS-BANCO read-only ate o plano de cutover total estar fechado.

---

*modulo-163 — 2026-09-22 — reconciliacao parcial autorizada por Luiz*

---

## PROMPT FF — Resolução das pendências P1/P2/P3/P4 (2026-09-22 ~12:05–12:20)

decisao=registros ativos no B1 preservados (Ana Carla, Paola, Leandro); registros da VPS entraram com ID NOVO + deps remapeadas
vps_banco_read_only_mantido=sim (`@@global.read_only=1`)

### Tabela de mapeamento ids (PASSO 6.3) — completa

| provedor | id_antigo_VPS | id_novo_B1 | nome | cpf |
|----------|---------------|------------|------|-----|
| carlos-net | 23 | 26 | ERINALDO BATISTA CARDOSO | 043.545.854-05 |
| carlos-net | 24 | 27 | THALIANE KETILE DA SILVA TORRES | 119.940.984-73 |
| superget | 333 | 340 | FRANCISCA SUELI CARVALHO SILVA | 048.753.364-03 |
| superget | 327 | 341 | FRANCISCA MATIAS DA SILVA CRUZ | 663.717.084-49 |
| superget | 328 | 342 | FRANCISCA DE PAULA DA SILVA RIBEIRO | 046.089.644-02 |
| superget | 329 | 343 | FRANCISCA MARIA DA SILVA | 512.119.714-49 |
| superget | 330 | 344 | FRANCISCO PEDRO RIBEIRO | 702.129.704-10 |
| superget | 331 | 345 | FRANCISCO MARCIO DA SILVA | 094.895.984-37 |
| superget | 332 | 346 | FRANCISCO ROBSON DE OLIVEIRA | 062.279.984-35 |

deps=contratos/SO/AL/invoices/nfcoms trazidos com client_id remapeado; IDs originais de contrato/fatura preservados quando livres; ALs 1916–1922 remapeados para novos ids quando colidiam

### Resultados por passo

p1_erinaldo_inserido=sim (id_novo=26; contrato 17→client_id=26; SO 17; AL 126,128)
p2_thaliane_inserida=sim (id_novo=27; contrato 18→client_id=27; SO 18; AL 129) — CASO ORIGINAL LUIZ
p3_francisca_inserida=sim (id_novo=340; contrato 343; 12 invoices; SO 343; AL 1947–1948)
p4_6_clientes_inseridos=
- 327→341 (+ contrato/12 inv/SO/AL)
- 328→342 (+ contrato/25 inv/SO/AL/nfcom 254)
- 329→343 (+ contrato/12 inv/SO/AL)
- 330→344 (+ contrato/12 inv/SO/AL)
- 331→345 (+ contrato/12 inv/SO/AL)
- 332→346 (+ contrato/13 inv/SO/AL/nfcom 255)
p4_colisao_cpf_inesperada=nenhuma

extra_pos_validacao=invoice carlos-net id=159 (client_id=22 charliane) ausente no B1 — inserida para fechar COUNT invoices (159=159)

### Validação final

cobertura_cpf_vps_em_b1=carlos-net 0 missing; superget 0 missing
contagens_finais=
| tabela | VPS | B1 |
|--------|-----|-----|
| carlos clients | 25 | 27 (extras locais Ana Carla) |
| carlos contracts | 19 | 19 |
| carlos invoices | 159 | 159 |
| superget clients | 337 | 346 (extras locais Leandro/Paola) |
| superget contracts | 347 | 348 |
| superget invoices | 4617 | 4617 |

validacao_3_casos_originais_luiz (API real no pod backend app-k3s):
- Antonio GET /api/isp/clients/25 → 200 id=25
- Thaliane GET /api/isp/clients/27 → 200 id=27; search CPF 119.940.984-73 → 200 n=1
- Leandro GET /api/isp/clients/339 → 200 id=339; search CPF → 200 n=1
observacao_leandro=canônico atual no B1 é id=339 (active); ids 327–330/338 cancelled (não alterados neste prompt além do estado já existente)

### PASSO 7 — App antiga VPS-APP

aplicacao_antiga_vps_app_parada=sim
nota=VPS-APP usa PM2 (nao Docker). Parados: `provix-backend` (id 1), `provix-frontend` (id 2)
comando_reversao=`pm2 start provix-backend && pm2 start provix-frontend`
deixados_online=nfcom-service, olt-service (fora do escopo backend/frontend)
vms_nao_desligadas=sim (VPS-APP e VPS-BANCO continuam ligadas)
vps_banco_permanece_read_only=sim

### Pendências P1–P4 do EE

status_pendencias=resolvidas via remap (texto das secoes P1–P4 acima permanece como historico do EE; acao efetiva no FF)

---

*modulo-163 — completo apos PROMPT FF — 2026-09-22*
