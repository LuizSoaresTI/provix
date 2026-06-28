#!/usr/bin/env node
/**
 * Inspeciona sis_boleto.sql sem expor valores de tokens/segredos.
 * Uso: node scripts/mkauth-import/inspect-sis-boleto.js --file=/caminho/sis_boleto.sql
 */
const fs = require('fs');
const { extractCreateTableColumns, extractInserts } = require('./sql-parse.util');

const fileArg = process.argv.find((a) => a.startsWith('--file='));
if (!fileArg) {
  console.error('Uso: node inspect-sis-boleto.js --file=/caminho/sis_boleto.sql');
  process.exit(1);
}

const filePath = fileArg.split('=').slice(1).join('=');
const text = fs.readFileSync(filePath, 'utf8');

const columns = extractCreateTableColumns(text, 'sis_boleto');
console.log('COLUMNS_COUNT:', columns.length);
console.log('COLUMNS:', columns.join(', '));

const rows = extractInserts(text, 'sis_boleto', columns);
console.log('ROWS:', rows.length);

const SENSITIVE = /password|secret|token|key|cert|private|senha|chave/i;
const GATEWAY_HINTS = /gerencianet|efi|galax|iugu|pagseguro|sicoob|asaas|banco|gateway|boleto|pix|client_id|conta/i;

function isFilled(v) {
  if (v == null) return false;
  const s = String(v).trim();
  return s !== '' && s !== '0' && s !== 'NULL' && s !== 'null';
}

const filledByCol = {};
for (const col of columns) filledByCol[col] = 0;

for (const row of rows) {
  for (const col of columns) {
    if (isFilled(row[col])) filledByCol[col]++;
  }
}

console.log('\nFILLED_COUNTS (non-empty rows per column):');
for (const col of columns) {
  if (filledByCol[col] > 0) {
    const tag = SENSITIVE.test(col) ? ' [SENSITIVE]' : '';
    const gw = GATEWAY_HINTS.test(col) ? ' [GW-HINT]' : '';
    console.log(`  ${col}: ${filledByCol[col]}/${rows.length}${tag}${gw}`);
  }
}

console.log('\nGATEWAY_FIELD_ANALYSIS (presence only, no values):');
for (const col of columns) {
  if (!GATEWAY_HINTS.test(col)) continue;
  const filled = filledByCol[col];
  console.log(`  ${col}: ${filled > 0 ? 'PREENCHIDO' : 'vazio'} (${filled}/${rows.length})`);
}
