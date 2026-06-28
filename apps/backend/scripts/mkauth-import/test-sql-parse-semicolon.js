#!/usr/bin/env node
/**
 * Teste: INSERT com ; dentro de string literal nao deve ser truncado.
 */
const assert = require('assert');
const {
  extractInserts,
  extractCreateTableColumns,
  findSqlStatementEnd,
} = require('./sql-parse.util');

const sql = `
CREATE TABLE \`sis_cliente\` (
  \`id\` int(11) NOT NULL,
  \`login\` varchar(64) DEFAULT NULL,
  \`nome\` varchar(255) DEFAULT NULL,
  \`obs\` text DEFAULT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

INSERT INTO \`sis_cliente\` VALUES (1,'user1','Nome A',NULL);
INSERT INTO \`sis_cliente\` VALUES (2,'user2','Nome B','texto com ponto e virgula; dentro do campo');
INSERT INTO \`sis_cliente\` VALUES (3,'user3','Nome C',NULL);
`;

const schema = extractCreateTableColumns(sql, 'sis_cliente');
const rows = extractInserts(sql, 'sis_cliente', schema);
assert.strictEqual(rows.length, 3, `esperado 3 rows, obteve ${rows.length}`);
assert.strictEqual(rows[1].login, 'user2');
assert.ok(String(rows[1].obs).includes(';'), 'campo obs deve preservar ponto-e-virgula');

const ins2 = sql.indexOf('INSERT INTO `sis_cliente` VALUES (2,');
const end2 = findSqlStatementEnd(sql, ins2);
const block2 = sql.slice(ins2, end2 + 1);
assert.ok(block2.includes('dentro do campo'), 'statement end nao pode cortar no ; interno');
const rows2 = extractInserts(block2, 'sis_cliente', schema);
assert.strictEqual(rows2.length, 1, 'bloco isolado com ; em string deve parsear 1 row');

console.log('OK: sql-parse-semicolon-in-string');
