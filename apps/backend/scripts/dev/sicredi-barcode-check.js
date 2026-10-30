const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const fonte = path.resolve(__dirname, '../../src/isp/gateways/sicredi/sicredi-barcode.util.ts');
const transpilado = ts.transpileModule(fs.readFileSync(fonte, 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const saida = path.join('/tmp', 'sicredi-barcode.util.js');
fs.writeFileSync(saida, transpilado.outputText);
const { extrairNossoNumeroDoCodigoBarras } = require(saida);

const exemplo = '74891886400000500001125100614205120315335103';
const nosso = extrairNossoNumeroDoCodigoBarras(exemplo);
assert.strictEqual(nosso, '251006142');
console.log(`exemplo ${exemplo} => ${nosso} ok`);

assert.throws(() => extrairNossoNumeroDoCodigoBarras('00190000000000000000000000000000000000000000'), /748/);
console.log('banco diferente rejeitado ok');

assert.throws(() => extrairNossoNumeroDoCodigoBarras('74891'), /44/);
console.log('tamanho invalido rejeitado ok');

console.log('sicredi-barcode-check ok');
