#!/usr/bin/env node
const fs = require('fs');
const util = require('./sql-parse.util');

const file =
  process.argv[2] ||
  '/tmp/mkauth-import/885df7b2-2ab2-4ee2-826b-205847c5fd7c/sql/opt/mk-auth/dados/2602INNE122EC478/sis_cliente.sql';
const targetBlock = Number(process.argv[3] || 1098);

const content = fs.readFileSync(file, 'latin1');
const schema = util.extractCreateTableColumns(content, 'sis_cliente');

function mask(s) {
  return s.replace(/'([^'\\]|\\.)*'/g, (m) => {
    const inner = m.slice(1, -1);
    if (/\d{10,}/.test(inner.replace(/\D/g, ''))) return "'***MASKED***'";
    if (inner.length > 40) return `'${inner.slice(0, 12)}...***'`;
    return "'***'";
  });
}

function findStatementEnd(sql, start) {
  let depth = 0;
  let inStr = false;
  let q = null;
  for (let i = start; i < sql.length; i++) {
    const ch = sql[i];
    if (inStr) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === q) {
        if (sql[i + 1] === q) {
          i++;
          continue;
        }
        inStr = false;
        q = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      inStr = true;
      q = ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ';' && depth === 0) return i;
  }
  return sql.length - 1;
}

const re = /INSERT\s+INTO\s+[`"]?(\w+)[`"]?/gi;
let m;
let blockNo = 0;
while ((m = re.exec(content))) {
  if (util.normalizeTableName(m[1]) !== 'sis_cliente') continue;
  blockNo++;
  if (blockNo !== targetBlock) continue;

  const start = m.index;
  const slice = content.slice(start);
  const naiveEnd = slice.indexOf(';');
  const blockNaive = slice.slice(0, naiveEnd + 1);
  const properEnd = findStatementEnd(content, start);
  const blockProper = content.slice(start, properEnd + 1);

  const rowsNaive = util.extractInserts(blockNaive, 'sis_cliente', schema);
  const rowsProper = util.extractInserts(blockProper, 'sis_cliente', schema);
  const allRows = util.extractInserts(content, 'sis_cliente', schema);

  const insP = blockProper.match(/INSERT\s+INTO\s+[`"]?sis_cliente[`"]?\s*(\([^)]+\))?\s*VALUES\s*/i);
  const vsp = start + blockProper.indexOf(insP[0]) + insP[0].length;
  const valuesOnly = content.slice(vsp, properEnd);
  const parsedValues = util.parseInsertValuesBlock(valuesOnly);

  console.log(
    JSON.stringify(
      {
        blockNo,
        naiveLen: blockNaive.length,
        properLen: blockProper.length,
        truncatedByNaiveSemi: blockProper.length - blockNaive.length,
        rowsNaive: rowsNaive.length,
        rowsProper: rowsProper.length,
        valuesRowsInBlock: parsedValues.length,
        totalExtractedRows: allRows.length,
        schemaCols: schema.length,
        valueColsFirstRow: parsedValues[0]?.length,
      },
      null,
      2,
    ),
  );

  if (blockNaive.length !== blockProper.length) {
    console.log('\n=== TRUNCATION POINT (masked) ===');
    console.log(mask(blockNaive.slice(-300)));
    console.log('--- continues ---');
    console.log(mask(blockProper.slice(blockNaive.length - 80, blockNaive.length + 300)));
  }

  console.log('\n=== BLOCK START (masked 1500 chars) ===');
  console.log(mask(blockProper.slice(0, 1500)));

  process.exit(0);
}

console.error(`Block ${targetBlock} not found`);
