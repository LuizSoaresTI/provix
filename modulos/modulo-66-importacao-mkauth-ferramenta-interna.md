# Modulo 66 — Importacao MK-Auth (ferramenta interna Super Admin)

**Data:** 25/06/2026  
**Tipo:** Ferramenta CLI interna (modelo ReceitaNet)  
**Status:** Implementado, commitado no Git; testado com fixtures simples e robustos (sinteticos)

---

## Teste robusto (sintetico) — 25/06/2026

Fixtures em `test-fixtures-robust/` + gerador `generate-robust-radacct.js` (50k linhas).

| Cenario | Resultado esperado |
|---------|-------------------|
| 1 Multi-NAS | `syn_multinas` resolve NAS-B (`192.168.20.1`) — sessao mais recente |
| 2 Plano suspeito | `ALUGUEL_CASA` em revisao; nao importado no commit |
| 3 Streaming radacct | 50k+ linhas, tempo e memoria reportados pelo `run-robust-validation.js` |
| 4 Sem radacct | `syn_sem_radacct` com nas_id/pop_id NULL, marcado revisao |
| 5 Linha malformada | Erro logado em `nas.sql`, demais registros processados |

Scripts auxiliares: `reset-test-provider-data.js`, `run-robust-validation.js`

```bash
node scripts/mkauth-import/generate-robust-radacct.js --lines=50000
node scripts/mkauth-import/reset-test-provider-data.js --slug=mkauth-import-test
node scripts/mkauth-import/run-robust-validation.js --slug=mkauth-import-test
```

## Descricao

Ferramenta interna para migrar dados de um backup MK-Auth (arquivos `.sql` extraidos do `.maz`) para um provedor Provix **ja criado e vazio**. Segue o padrao **previa antes de commit** dos modulos 63/64 (importacao Efi).

**Publico:** Super Admin / Luiz — nao e autoatendimento do provedor.

---

## O que foi implementado

### Estrutura (`apps/backend/scripts/mkauth-import/`)

| Arquivo | Funcao |
|---------|--------|
| `sql-parse.util.js` | Parse de `INSERT INTO` (latin1, aspas escapadas, multiplas linhas VALUES) |
| `parser.js` | Le `*.sql` do diretorio; streaming linha a linha para `radacct` (sessao mais recente por username) |
| `mapper.js` | Mapeamento puro MK-Auth -> Provix (NAS/POP, planos, clientes/contratos, faturas) |
| `import-service.js` | Orquestra `runPreview()` (sem gravar) e `runCommit()` (transacao ordenada) |
| `run-preview.js` | CLI previa — gera `preview-result.json` + `.summary.json` |
| `run-commit.js` | CLI commit — grava no schema `provix_isp_{slug}` |
| `ensure-test-provider.js` | Cria provedor descartavel vazio (v001 + migrations released) |
| `test-fixtures/` | SQL minimo para teste automatizado |

### Tabelas MK-Auth suportadas

`nas`, `sis_plano`, `sis_cliente`, `radcheck`, `radusergroup`, `radacct`, `sis_lanc`

### Regras de mapeamento

- **NAS** -> 1 POP + 1 NAS por linha em `nas.sql`
- **sis_plano** -> `service_plans`; planos suspeitos (ALUGUEL, CASA, velocidade 0) ficam em revisao
- **sis_cliente** -> `clients` + `contracts`; NAS via `radacct` (sessao mais recente) -> `nasipaddress`
- **radcheck** (Password) -> `contracts.pppoe_password`
- **sis_lanc** -> `invoices` com status pending/overdue/paid/cancelled

### Protecoes

- Previa **nunca grava** no schema do provedor
- Commit bloqueado se `clients/contracts/invoices > 0` sem `--forcar`
- Planos em revisao ignorados no commit salvo `--aprovar-planos=nome1,nome2`
- Parsing tolerante: linha malformada e logada, processamento continua

---

## Uso

Executar a partir de `apps/backend/` (requer `.env` com acesso ao MariaDB):

```bash
# 1. Extrair .maz para pasta com *.sql
# 2. Previa (nao grava)
node scripts/mkauth-import/run-preview.js \
  --dir=/caminho/sql \
  --slug=slug-do-provedor \
  --out=/tmp/preview-result.json

# 3. Revisar preview-result.json

# 4. Commit
node scripts/mkauth-import/run-commit.js \
  --dir=/caminho/sql \
  --slug=slug-do-provedor \
  --preview-file=/tmp/preview-result.json

# Opcional: aprovar planos suspeitos
node scripts/mkauth-import/run-commit.js ... --aprovar-planos="ALUGUEL CASA"

# Reimportar em provedor com dados (cuidado)
node scripts/mkauth-import/run-commit.js ... --forcar
```

### Provedor de teste descartavel

```bash
node scripts/mkauth-import/ensure-test-provider.js --slug=mkauth-import-test
```

---

## Teste realizado (25/06/2026)

**Ambiente:** VPS-APP (`187.77.237.188`) + VPS-BANCO (`187.77.238.94`) — srv-dev nao possui `provix_core` local.

**Dados:** `test-fixtures/` (nao ha `.maz` real no servidor no momento do teste).

**Provedor:** `mkauth-import-test` (descartavel; nao e bflink/superget).

### Previa

| Entidade | Contagem |
|----------|----------|
| NAS origem | 1 |
| POPs mapeados | 1 |
| NAS mapeados | 1 |
| Planos total | 2 |
| Planos em revisao | 1 |
| Planos importaveis | 1 |
| Clientes | 3 |
| Contratos | 3 |
| Faturas | 4 |

Faturas por status: overdue=2, paid=1, cancelled=1  
Clientes sem NAS resolvido: 1 (sem sessao radacct)

### Commit

| Tabela | Inseridos | Contagem final |
|--------|-----------|----------------|
| pops | 1 | 1 |
| nas | 1 | 1 |
| service_plans | 1 | 1 |
| clients | 3 | 3 |
| contracts | 3 | 3 |
| invoices | 4 | 4 |

Plano suspeito `ALUGUEL CASA` ignorado (1 plano em revisao).

### Protecao duplicacao

Segundo commit sem `--forcar` **bloqueado** com mensagem de erro esperada.

---

## Arquivos criados

- `apps/backend/scripts/mkauth-import/sql-parse.util.js`
- `apps/backend/scripts/mkauth-import/parser.js`
- `apps/backend/scripts/mkauth-import/mapper.js`
- `apps/backend/scripts/mkauth-import/import-service.js`
- `apps/backend/scripts/mkauth-import/run-preview.js`
- `apps/backend/scripts/mkauth-import/run-commit.js`
- `apps/backend/scripts/mkauth-import/ensure-test-provider.js`
- `apps/backend/scripts/mkauth-import/test-fixtures/*.sql` (7 arquivos)
- `modulos/modulo-66-importacao-mkauth-ferramenta-interna.md`

## Arquivos modificados

Nenhum modulo concluido do backend/frontend foi alterado — apenas scripts novos na pasta `scripts/mkauth-import/`.

---

## Endpoints

Nenhum — ferramenta exclusivamente CLI por enquanto.

---

## Observacoes importantes

1. **UI Super Admin** para importacao MK-Auth nao foi criada neste modulo — apenas scripts.
2. Commit **nao sincroniza Mikrotik** (importacao historica).
3. Coluna `pops.emite_nfcom` (migration v030, status testing) nao e usada no INSERT — compativel com schemas v001–v026.
4. Backup `.maz` real do Luiz ainda nao encontrado no servidor; quando disponivel, rodar previa antes do commit.
5. Backup `.maz` real do Luiz: rodar previa antes do commit quando disponivel.

---

*Provix — Modulo 66 — Importacao MK-Auth*
