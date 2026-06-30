# Infraestrutura — Migração para VPS (APP + BANCO)

**Data de execução:** 19/06/2026  
**Status:** Aguardando validação final de Luiz

---

## Servidores

| Papel | IP | Hostname |
|-------|-----|----------|
| VPS-APP (nova produção) | 187.77.237.188 | vps-app-provix |
| VPS-BANCO | 187.77.238.94 | provixisp-banco |
| Servidor antigo (Proxmox) | 45.169.83.155 | **Isolado por firewall (30/06/2026)** — ver secao abaixo |

---

## Isolamento do servidor antigo (30/06/2026)

**Motivo:** durante testes de regressao do modulo 69 (extracao do `PdfService`), o agente tratou `45.169.83.155` como producao e processou XML fiscal real da SuperGet (NFCom #32, ambiente `producao`) nesse servidor, que ja estava formalmente decomissionado (DNS aponta para `187.77.237.188` desde a migracao de 19/06/2026).

**Acao executada (srv-dev → 45.169.83.155):**
```bash
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
printf 'y\n' | ufw enable
```

**Estado apos isolamento:** SSH a partir do srv-dev (`170.233.123.26`) retorna `Connection timed out` (porta 22 bloqueada para novas conexoes). Servidor permanece ligado (nao desligado) ate decisao explicita de Luiz.

**Pendencia:** artefatos em `/tmp` na 45.169 (`nfcom-e2e-superget-32.pdf`, `comodato-bflink-1.pdf`) nao puderam ser apagados via SSH apos o bloqueio — requer console do provedor ou janela temporaria de acesso autorizado.

**Evidencia de teste do modulo 69 coletada na 45.169:** invalida para aprovacao de modulo. Reteste obrigatorio na VPS-APP oficial (`187.77.237.188`) apos deploy formal.

---

## Etapas concluídas

### VPS-BANCO
- MariaDB 11.8.6 instalado, UFW, usuário `provix` restrito
- Backup de produção restaurado e validado
- phpMyAdmin com restrição de IP

### VPS-APP
- Node.js 20.20.2 + PM2
- Código sincronizado (rsync — git clone sem chave SSH)
- Backend e frontend buildados
- `.env` backend → `DB_HOST=187.77.238.94`
- `.env.local` frontend → `https://app.provixisp.com.br/api`
- PM2: provix-backend, provix-frontend, nfcom-service
- Apache proxy reverso + SSL Let's Encrypt
- DNS `app.provixisp.com.br` → 187.77.237.188

### Correção pós-restore (VPS-BANCO)
O restore `--all-databases` sobrescreveu o usuário `provix@187.77.237.188`. Recriado com grants para IP e hostname Hostinger (`srv1769993.hstgr.cloud`).

---

## Testes (19/06/2026)

| Teste | Resultado |
|-------|-----------|
| https://app.provixisp.com.br/login | 200 |
| Backend NestJS (porta 3001) | Online |
| Frontend Next.js (porta 3000) | Online |
| nfcom-service (porta 5001) | Online |
| Conexão backend → MariaDB remoto | OK |
| SSL Let's Encrypt | Válido até 2026-09-17 |

---

## Pendências

1. **Validação manual por Luiz:** login, faturas, NFCom, boleto/Sicoob, OLT
2. ~~**Desligar servidor antigo** (45.169.83.155) somente após confirmação explícita~~ **Parcialmente resolvido (30/06/2026):** isolado por UFW (SSH bloqueado). Desligamento fisico aguarda confirmacao explicita e limpeza de `/tmp` via console.
3. **Chave SSH GitHub** na VPS-APP para deploys futuros via git
4. **Documentar** recriação do usuário `provix` remoto após cada restore de `--all-databases`
5. **Apagar artefatos fiscais** remanescentes em `/tmp` na 45.169.83.155 (console do provedor)

### Concluído pós-migração (20/06/2026)

- **UFW na VPS-APP** — ver `modulos/infraestrutura-firewall-vps-app.md`

---

## Observações

- `NEXT_PUBLIC_API_URL` definitivo: `https://app.provixisp.com.br/api`
- Servidor antigo isolado por firewall desde 30/06/2026 (nao recebe SSH externo)
- Arquivos `.md` não sobem ao servidor de aplicação
