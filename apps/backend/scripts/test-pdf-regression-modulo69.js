/**
 * Regressao modulo 69 — PdfService compartilhado (NFCom DANFE + Comodato)
 *
 * Uso:
 *   node scripts/test-pdf-regression-modulo69.js nfcom-danfe [--xml=/path/to.xml]
 *   node scripts/test-pdf-regression-modulo69.js nfcom-e2e --slug=superget --id=32
 *   node scripts/test-pdf-regression-modulo69.js comodato --slug=bflink --contract=1
 */
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const { NestFactory } = require('@nestjs/core');

const distCandidates = [
  path.join(__dirname, '../dist/src'),
  path.join(__dirname, '../dist'),
];
const distRoot = distCandidates.find((p) => fs.existsSync(path.join(p, 'app.module.js')));
if (!distRoot) {
  console.error('ERRO: build dist nao encontrado. Execute npm run build.');
  process.exit(1);
}

const { AppModule } = require(path.join(distRoot, 'app.module'));
const { NfcomDanfeService } = require(path.join(distRoot, 'isp/nfcom/nfcom-danfe.service'));
const { NfcomService } = require(path.join(distRoot, 'isp/nfcom/nfcom.service'));
const { ComodatoService } = require(path.join(distRoot, 'isp/comodato/comodato.service'));

function argValue(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : undefined;
}

function pdfEvidence(buffer, outPath) {
  fs.writeFileSync(outPath, buffer);
  const header = buffer.slice(0, 5).toString('ascii');
  return {
    bytes: buffer.length,
    header,
    valid: header === '%PDF-',
    path: outPath,
  };
}

async function testNfcomDanfe(xmlPath) {
  const xml = fs.readFileSync(xmlPath, 'utf8');
  const chaveMatch = xml.match(/Id="NFCom(\d{44})"/i) || xml.match(/<chNFCom>(\d{44})<\/chNFCom>/i);
  const chave = chaveMatch ? chaveMatch[1] : '';

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const danfe = app.get(NfcomDanfeService);
    const pdf = await danfe.generatePdf({
      xml,
      chave,
      protocolo: 'TESTE-REGRESSAO-M69',
      ambiente: 'producao',
      status: 'autorizada',
      providerName: 'SUPERGET',
      providerCnpj: '59.078.849/0001-20',
      providerTradeName: 'SUPERGET PROVEDOR DE INTERNET LTDA',
      providerPhone: '(84) 98160-9446',
      providerCity: 'NATAL',
      providerState: 'RN',
      regime: 'simples',
    });
    const evidence = pdfEvidence(pdf, '/tmp/nfcom-danfe-regression-m69.pdf');
    console.log('NFCom DANFE (NfcomDanfeService.generatePdf):', JSON.stringify(evidence));
    if (!evidence.valid) process.exit(1);
  } finally {
    await app.close();
  }
}

async function testNfcomE2e(slug, id) {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const nfcom = app.get(NfcomService);
    const { buffer, filename } = await nfcom.downloadDanfe(slug, id);
    const evidence = pdfEvidence(buffer, `/tmp/nfcom-e2e-${slug}-${id}.pdf`);
    console.log('NFCom E2E (NfcomService.downloadDanfe):', JSON.stringify({ filename, ...evidence }));
    if (!evidence.valid) process.exit(1);
  } finally {
    await app.close();
  }
}

async function testComodato(slug, contractId) {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const comodato = app.get(ComodatoService);
    const html = await comodato.generateHtml(slug, contractId);
    if (!html.includes('Termo') && !html.includes('comodato') && html.length < 200) {
      throw new Error('HTML do comodato parece invalido ou vazio');
    }
    const pdf = await comodato.generatePdf(slug, contractId);
    const evidence = pdfEvidence(pdf, `/tmp/comodato-${slug}-${contractId}.pdf`);
    console.log('Comodato E2E (ComodatoService.generatePdf):', JSON.stringify({
      htmlBytes: Buffer.byteLength(html, 'utf8'),
      ...evidence,
    }));
    if (!evidence.valid) process.exit(1);
  } finally {
    await app.close();
  }
}

(async () => {
  const mode = process.argv[2];
  if (mode === 'nfcom-danfe') {
    const xmlPath = argValue('xml') || '/tmp/nfcom32-superget.xml';
    await testNfcomDanfe(xmlPath);
    return;
  }
  if (mode === 'nfcom-e2e') {
    const slug = argValue('slug');
    const id = Number(argValue('id'));
    if (!slug || !id) throw new Error('Use --slug= e --id=');
    await testNfcomE2e(slug, id);
    return;
  }
  if (mode === 'comodato') {
    const slug = argValue('slug');
    const contractId = Number(argValue('contract'));
    if (!slug || !contractId) throw new Error('Use --slug= e --contract=');
    await testComodato(slug, contractId);
    return;
  }
  console.log('Modos: nfcom-danfe | nfcom-e2e | comodato');
  process.exit(1);
})().catch((err) => {
  console.error('FALHA:', err.message || err);
  process.exit(1);
});
