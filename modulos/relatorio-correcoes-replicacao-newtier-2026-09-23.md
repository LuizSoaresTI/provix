# Relatorio — Correcoes da replicacao newtier (23/09/2026)

data=2026-09-23
periodo_aproximado=00:10–01:00 (America/Fortaleza)
ambiente=newtier (banco-1-k3s + banco-2-k3s)
executado_via=srv-dev → k3s-dev → banco-1-k3s / banco-2-k3s
servidores_de_producao_contatados=banco-1-k3s e banco-2-k3s (alteracao); VPS-BANCO nao alterada
autorizado_por=Luiz (prompts desta sessao)
git=nao (modulos/*.md fica local)

---

## Contexto

O WhatsApp `[Provix newtier] HEARTBEAT (ainda em PROBLEMA)` vigiava a ponte antiga **VPS-BANCO → banco-1**. Depois do corte, o site grava no **banco-1**. Essa copia velha quebrou (GTID `0-1-1575` vs dominio `0-101`) e o alerta nao dizia nome/IP de quem copiava de quem.

Decisao desta sessao: parar de vez a replica da VPS-BANCO; manter a copia ao vivo **banco-1 → banco-2**; alerta diario 00:00 no banco-2, por schema/provedor, com integridade e tamanhos.

---

## 1. O alerta antigo nao identificava os servidores

**Problema:** o Heartbeat mostrava so `PROBLEMA`, `behind=NULL` e o erro de GTID. Nao dava para ver qual maquina e qual IP.

**Correcao (passo intermediario, depois desligado):**
- `/usr/local/sbin/monitor-replicacao-banco1.py` passou a incluir:

```
servidor=banco-1-k3s (srv1996023)
ip=2.25.198.121  wg=10.10.10.2
origem=VPS-BANCO 187.77.238.94:3306
```

**Doc:** `modulo-151-atualizacao-nome-ip-alerta.md`

---

## 2. A sincronizacao vigiada estava errada

**O que o Heartbeat media:** VPS-BANCO `187.77.238.94` → banco-1-k3s `2.25.198.121`.

**Por que PROBLEMA:** `Slave_SQL_Running=No`. A VPS-BANCO queria aplicar GTID `0-1-1575`; o banco-1 ja escreve no dominio `0-101`. Os dois bancos ja tinham vidas diferentes.

**O que NAO era o alerta:** o bloco “atividade no binlog” (carlos-net, hi-digital, superget, `provix_radius`) era escrita **local do banco-1** (site ao vivo), nao dado chegando da VPS-BANCO.

**Caminho vivo do site (nao mexido):**

```
usuario → app-k3s 2.25.197.150 → MaxScale 10.10.10.1:4006 → banco-1 10.10.10.2
```

---

## 3. Parar de vez a replica VPS-BANCO no banco-1

**Autorizacao:** Luiz — “PARA A REPLICA” / seguir a recomendacao.

**Executado no banco-1-k3s:**
- `STOP SLAVE; RESET SLAVE ALL;`
- `SHOW SLAVE STATUS` vazio (0 linhas)
- `provix-replicacao-monitor.timer` `disable --now` (Heartbeat antigo nao volta)
- banco-1 permanece mestre: `server_id=101`, `read_only=OFF`, GTID `0-101-*`

**Nao feito:** `START SLAVE`. VPS-BANCO nao foi alterada.

---

## 4. Replica ao vivo correta: banco-1 → banco-2

| Papel | Nome | IP publico | WireGuard |
|-------|------|------------|-----------|
| Mestre | banco-1-k3s (srv1996023) | 2.25.198.121 | 10.10.10.2 |
| Replica | banco-2-k3s (srv-banco-2-k3s) | 45.169.83.187 | 10.10.10.4 |

**Estado apos a correcao (lido no banco-2):**
- `Master_Host=10.10.10.2`
- `Slave_IO_Running=Yes`
- `Slave_SQL_Running=Yes`
- `Seconds_Behind_Master=0`
- GTID dos dois lados igual (ex.: `0-101-11755`)

INSERT/UPDATE/DELETE no banco-1 ja caem no banco-2 o dia inteiro. O job das 00:00 nao e dump e nao inicia a copia.

---

## 5. Alerta diario 00:00 no banco-2 (por schema)

**Regras:**
- Alerta so se o schema teve escrita (INSERT/UPDATE/DELETE) na janela
- Schemas: `provix_isp_*` e `provix_core` (super admin)
- `provix_radius` nao gera sucesso (escrita continua de sessao)
- A meia-noite so mede, compara integridade com o banco-1 e avisa

**Cada sucesso:**
- Sincronizacao Realizada com Sucesso
- Provedor / Schema
- servidor banco-2 + origem banco-1 (nome e IP)
- Inicio / Fim da janela
- Tamanho sincronizado (bytes do binlog daquele schema)
- Tamanho no inicio / Tamanho final (banco-2)
- Integridade: tabelas iguais; tamanho banco-1 / banco-2

**Integridade PROBLEMA** so se faltar/sobrar tabela ou a replica banco-2 estiver parada.
Tamanho InnoDB pode diferir alguns MB (fragmentacao) com dados iguais — isso nao gera alarme.

**Arquivos no banco-2:**
- `/usr/local/sbin/monitor-replica-banco2.py`
- `provix-replica-banco2.timer` — `OnCalendar=00:00` America/Fortaleza
- `/var/log/provix/replica-banco2.log`
- `/var/log/provix/replica-banco2.state`
- `/etc/logrotate.d/provix-replica-banco2`

Ancora gravada em 2026-09-23 00:54. Primeiro WhatsApp de sucesso: **2026-09-24 00:00**.

**Doc de detalhe:** `modulo-164-replica-banco2-alerta-diario.md`

---

## 6. Teste: delete de cliente SuperGet

**Acao do Luiz:** cancelar cliente no SuperGet (soft delete, `status=cancelled`).

**Resultado (lidos nos dois bancos, atraso 0):**

| Item | banco-1 | banco-2 |
|------|---------|---------|
| Cliente 350 FRANCISCO LUIZ BEZERRA SOARES | cancelled 2026-09-23 03:56:47 | cancelled 2026-09-23 03:56:47 |
| Total clients | 356 | 356 |
| active / cancelled | 339 / 17 | 339 / 17 |
| GTID | 0-101-11755 | 0-101-11755 |

A replica ao vivo identificou e aplicou. O WhatsApp das 00:00 inclui o SuperGet na janela do dia seguinte.

---

## Estado final (checklist)

| Item | Status |
|------|--------|
| Replica VPS-BANCO → banco-1 | parada (`RESET SLAVE ALL`) |
| Heartbeat antigo no banco-1 | desligado |
| Replica banco-1 → banco-2 | ao vivo, atraso 0 |
| Alerta 00:00 no banco-2 por provedor/`provix_core` | ativo (primeiro envio 24/09 00:00) |
| Site (app-k3s → MaxScale → banco-1) | sem mudanca de caminho |
| START SLAVE no banco-1 | nao executado |

---

## Arquivos

**Criados**
- `/usr/local/sbin/monitor-replica-banco2.py` (banco-2)
- `/etc/systemd/system/provix-replica-banco2.{service,timer}`
- `/etc/logrotate.d/provix-replica-banco2`
- `modulos/modulo-151-atualizacao-nome-ip-alerta.md`
- `modulos/modulo-164-replica-banco2-alerta-diario.md`
- este relatorio

**Alterados**
- `/usr/local/sbin/monitor-replicacao-banco1.py` (nome/IP; timer depois desligado)
- backup: `monitor-replicacao-banco1.py.bak-20260923`

**Endpoints:** nenhum (nao e API).

---

## Observacoes

- Segredo Evolution copiado para o banco-2 (modo 600); valor nao documentado.
- Dry-run 2026-09-23 00:54: replica SAUDAVEL, 0 mensagens (janela recem-ancorada).
- VPS-BANCO (`187.77.238.94`) ficou fora da sincronizacao do newtier. Nao e mais origem.

segredo_impresso=nao
deploy_aplicacao=nao
tipo_loadbalancer=nao
