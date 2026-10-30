const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const fonte = path.resolve(__dirname, '../../src/isp/gateways/sicredi/sicredi-settlement.util.ts');
const transpilado = ts.transpileModule(fs.readFileSync(fonte, 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const saida = path.join('/tmp', 'sicredi-settlement.util.js');
fs.writeFileSync(saida, transpilado.outputText);
const { decidirAcao } = require(saida);

const base = {
  status: 'pending',
  gateway: 'sicredi',
  valorNominal: 100,
  descontoAplicavel: 5,
};
const consultaPaga = { liquidado: true, valorPago: 94.99 };
const consultaAberta = { liquidado: false, valorPago: null };
const reabre = { reabrirFaturaEstorno: true };
const naoReabre = { reabrirFaturaEstorno: false };

const casos = [
  ['BAIXAR', decidirAcao(base, consultaPaga, naoReabre, 'LIQUIDACAO_PIX')],
  ['JA_PAGA', decidirAcao({ ...base, status: 'paid' }, consultaPaga, naoReabre, 'LIQUIDACAO_PIX')],
  ['PAGO_EM_CANCELADA', decidirAcao({ ...base, status: 'cancelled' }, consultaPaga, naoReabre, null)],
  ['VALOR_SUSPEITO', decidirAcao(base, { liquidado: true, valorPago: 94.98 }, naoReabre, 'LIQUIDACAO_REDE')],
  ['ESTORNO_REABRIR', decidirAcao({ ...base, status: 'paid' }, consultaAberta, reabre, 'ESTORNO_LIQUIDACAO_REDE')],
  ['ESTORNO_ALERTAR', decidirAcao({ ...base, status: 'paid' }, consultaAberta, naoReabre, null)],
  ['ESTORNO_AMBIGUO', decidirAcao(base, consultaPaga, reabre, 'ESTORNO_LIQUIDACAO_REDE')],
  ['SEM_ACAO', decidirAcao(base, consultaAberta, naoReabre, 'EM CARTEIRA')],
];

for (const [esperado, obtido] of casos) {
  assert.strictEqual(obtido, esperado);
  console.log(`${esperado} ok`);
}
console.log('sicredi-decidir-acao 8/8');
