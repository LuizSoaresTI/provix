#!/usr/bin/env node
/**
 * Analisa sis_boleto + sis_lanc para gateway (sem expor segredos).
 */
const path = require('path');
const { parseTable } = require('./parser');
const { resolveExtractionRoot } = require('./parser');

const importDir = process.argv[2] || '/tmp/mkauth-import/885df7b2-2ab2-4ee2-826b-205847c5fd7c';
const root = resolveExtractionRoot(importDir);

function isFilled(v) {
  if (v == null) return false;
  const s = String(v).trim();
  return s !== '' && s !== '0' && s !== 'NULL';
}

function maskPresence(row, cols) {
  const out = {};
  for (const c of cols) out[c] = isFilled(row[c]) ? 'PREENCHIDO' : 'vazio';
  return out;
}

async function main() {
  const sisBoleto = parseTable(root, 'sis_boleto');
  const sisLanc = parseTable(root, 'sis_lanc');

  console.log('ROOT:', root);
  console.log('sis_boleto rows:', sisBoleto.rows.length);
  console.log('sis_lanc rows:', sisLanc.rows.length);

  const boletoCols = [
    'id', 'utilizar', 'banco', 'gateway', 'nome', 'delconta',
    'cliente_id_gnet', 'cliente_secret_gnet', 'id_conta_gnet', 'token_gnet',
    'galax_id', 'iugu_token', 'token_pagseguro', 'token_juno',
    'codbanco', 'tipo',
  ];

  console.log('\n--- sis_boleto (presenca de campos, sem valores) ---');
  for (const row of sisBoleto.rows) {
    const p = maskPresence(row, boletoCols);
    console.log(`id=${row.id}:`, JSON.stringify(p));
  }

  const lancGwCols = ['chave_gnet', 'chave_gnet2', 'chave_juno', 'chave_galaxpay', 'chave_iugu', 'gwt_numero', 'numconta'];
  const counts = Object.fromEntries(lancGwCols.map((c) => [c, 0]));
  const numcontaDist = new Map();

  for (const row of sisLanc.rows) {
    for (const c of lancGwCols) {
      if (isFilled(row[c])) counts[c]++;
    }
    const nc = row.numconta;
    if (isFilled(nc)) numcontaDist.set(String(nc), (numcontaDist.get(String(nc)) || 0) + 1);
  }

  console.log('\n--- sis_lanc campos gateway (preenchidos/total) ---');
  for (const [c, n] of Object.entries(counts)) {
    console.log(`${c}: ${n}/${sisLanc.rows.length}`);
  }

  console.log('\n--- sis_lanc numconta distribuicao (top) ---');
  const sorted = [...numcontaDist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  for (const [k, v] of sorted) console.log(`numconta=${k}: ${v}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
