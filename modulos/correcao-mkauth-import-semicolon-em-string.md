# Correcao — falso positivo INSERT malformado (bloco 1098)

## Causa raiz

O aviso `sis_cliente: INSERT malformado ignorado (bloco 1098)` era um **falso positivo**.

`detectMalformedInserts` cortava cada INSERT no **primeiro** `;` do trecho (`indexOf(';')`), sem respeitar strings SQL. No bloco 1098, o campo de observacao contem texto livre com ponto-e-virgula:

```
'cliente com comodata  ont huawer linha telefonica\r\nnumero telefone; 3190-1806'
```

O corte ocorria em `telefone;` — o bloco truncado tinha 227 bytes (vs 1329 bytes reais) e o validador concluia 0 registros. O parser principal (`extractInserts` no arquivo inteiro) **ja extraia os 1833 clientes corretamente**.

## Tarefa 2 — Avaliacao de biblioteca NPM

Opcoes pesquisadas: `node-sql-parser`, `mysql-crud-parser`, `mysql-import`.

**Decisao: manter parser proprio, corrigir deteccao de limites de statement.**

Justificativa:
- O bug estava na camada de **validacao** (split por `;`), nao no tokenizer de VALUES
- `parseInsertValuesBlock` e `extractValuesBlock` ja tratam aspas escapadas e `''` dentro de strings
- `node-sql-parser` em arquivo de 43MB / 84k INSERTs adiciona dependencia, risco de memoria e mudanca de comportamento sem ganho comprovado
- Nenhuma lib NPM focada em mysqldump com INSERT posicional + CREATE TABLE no mesmo arquivo foi identificada como drop-in superior

## Correcao

- `findSqlStatementEnd()` — localiza `;` terminador respeitando strings e parenteses
- `detectMalformedInserts()` — usa limite correto do statement; auditoria bloco-a-bloco vs parse completo
- Teste `test-sql-parse-semicolon.js` — regressao para `;` dentro de string

## Contagens confirmadas (arquivo real Luiz)

| Arquivo | INSERTs (grep) | Registros parseados |
|---------|------------------|---------------------|
| sis_plano.sql | 15 | 15 |
| sis_cliente.sql | 1833 | 1833 |
| sis_lanc.sql | 84336 | 84336 |

**Zero** avisos de INSERT malformado apos correcao.

Nota: `clients_mapped` (1768) < 1833 porque 65 clientes referenciam planos ausentes em `sis_plano` ou em revisao — regra de negocio do mapper, nao perda do parser.
