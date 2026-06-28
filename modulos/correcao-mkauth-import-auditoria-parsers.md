# Correcao — radcheck senha PPPoE (Cleartext-Password vs tipo=log)

## Auditoria proativa (modulo 66/67)

### Parsers estruturais (Tarefa 4)

Todos os `.sql` passam por `sql-parse.util.js`:
- `parseTable()` → nas, sis_plano, sis_cliente, radcheck, radusergroup, sis_lanc
- `parseRadacctLatest()` → radacct (streaming + readSchemaHeader)

Nenhum parser duplicado com logica antiga.

### radcheck / radusergroup / nas (arquivo real)

| Tabela | Registros | schemaCols | unmapped | Status |
|--------|-----------|------------|----------|--------|
| radcheck | 4143 | 8 | 0 | OK mapeamento posicional |
| radusergroup | 1335 | 4 | 0 | OK |
| nas | 2 | 33 | 0 | OK (10.200.0.1, 10.204.220.14) |

## Bug encontrado e corrigido

`parseRadcheck()` usava `tipo === 'log'` para identificar senha. No MK-Auth real, **todas** as linhas radcheck tem `tipo=log` (Cleartext-Password, Framed-Protocol, Simultaneous-Use, etc.). O Map era sobrescrito pela **ultima** linha por usuario — em 1250/1267 casos a ultima linha NAO era senha (ex: Simultaneous-Use com valor `1`), gerando `passwordLen: 1` incorreto.

**Correcao:** senha apenas quando `attribute` contem `password` (ex: `Cleartext-Password`).

Script de regressao: `test-radcheck-password.js`  
Auditoria: `audit-sql-parsers.js`
