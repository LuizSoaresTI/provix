const assert = require('assert');
const { test } = require('node:test');
const fs = require('fs');
const path = require('path');
const { filtrarCandidatas, sqlCandidatas } = require('../../dist/common/storage/boleto-storage-resend');
const { BoletoStorageWriter } = require('../../dist/common/storage/boleto-storage-writer');
const { BoletoPdfResolver } = require('../../dist/common/storage/boleto-pdf-resolver');
const { BoletoStorageResendService } = require('../../dist/common/storage/boleto-storage-resend');
const { candidatosPdfOficial } = require('../../dist/common/storage/boleto-url-archive');
const { InvoiceColumnCache } = require('../../dist/common/storage/invoice-column-cache');
const { StorageService } = require('../../dist/common/storage/storage.service');

function lerEnv() {
  const valores = {};
  for (const linha of fs.readFileSync(path.join(__dirname, '..', '..', '.env'), 'utf8').split('\n')) {
    if (!linha || linha.startsWith('#') || !linha.includes('=')) continue;
    const i = linha.indexOf('=');
    valores[linha.slice(0, i)] = linha.slice(i + 1);
  }
  valores.STORAGE_ENABLED = 'true';
  valores.STORAGE_PROVIDERS = 'bflink';
  return valores;
}

function configDe(valores) {
  return { get: (chave) => valores[chave] };
}

test('url da efi vira o pdf direto', () => {
  const urls = candidatosPdfOficial(
    'https://download.sejaefi.com.br/v1/756292_2874_TAHI8/756292-21240-CAMEH0',
  );
  assert.equal(
    urls[0],
    'https://download.sejaefi.com.br/756292_2874_TAHI8/756292-21240-CAMEH0.pdf',
  );
  assert.equal(candidatosPdfOficial('data:application/pdf;base64,QQ==').length, 0);
});

test('sql de candidatas nao filtra pdf nem storage nem data', () => {
  const sql = sqlCandidatas('provix_isp_bflink');
  assert.equal(sql.includes('boleto_pdf'), false);
  assert.match(sql, /WHERE `id` > \?$/);
  assert.equal(sql.includes('storage_key` IS'), false);
  assert.equal(sql.includes('created_at` >'), false);
  assert.equal(sql.includes('created_at` <'), false);
});

test('filtro de candidatas fica na memoria', () => {
  const agora = new Date('2026-10-30T15:00:00Z');
  const ids = filtrarCandidatas([
    { id: 10, storage_key: null, created_at: '2026-10-30T12:00:00Z' },
    { id: 11, storage_key: 'ja-tem', created_at: '2026-10-30T12:00:00Z' },
    { id: 9, storage_key: '', created_at: '2026-10-20T12:00:00Z' },
  ], agora);
  assert.deepEqual(ids, [10]);
});

function memoria(estado) {
  return {
    query: async (sql, params) => {
      if (sql.startsWith('UPDATE')) {
        estado.row.storage_key = params[0];
        estado.row.storage_sha256 = params[1];
        estado.row.storage_size_bytes = params[2];
        estado.row.storage_content_type = params[3];
        return [];
      }
      if (sql.includes('information_schema')) {
        return estado.colunas.map((nome) => ({ column_name: nome }));
      }
      if (sql.includes('FROM `provix_core`.`providers`')) return [{ slug: 'bflink' }];
      if (sql.includes('MAX(`id`)')) return [{ max_id: estado.row.id }];
      if (sql.includes('WHERE `id` >')) return [{ ...estado.row }];
      if (sql.startsWith('SELECT `created_at`')) return [{ created_at: estado.row.created_at }];
      if (sql.includes('storage_content_type')) return [{ ...estado.row }];
      if (sql.includes('SELECT `boleto_pdf`')) return [{ boleto_pdf: estado.row.boleto_pdf }];
      if (sql.includes('SELECT `storage_key`')) return [{ storage_key: estado.row.storage_key }];
      throw new Error(`sql nao prevista ${sql.slice(0, 120)}`);
    },
  };
}

function montar(estado, valores) {
  const storage = new StorageService(configDe(valores));
  const colunas = new InvoiceColumnCache(memoria(estado));
  const writer = new BoletoStorageWriter(memoria(estado), storage, colunas);
  const resolver = new BoletoPdfResolver(memoria(estado), storage, colunas);
  const reenvio = new BoletoStorageResendService(memoria(estado), configDe(valores), storage, colunas, writer);
  return { storage, writer, resolver, reenvio };
}

const COLUNAS = [
  'id', 'created_at', 'boleto_pdf', 'storage_key', 'storage_sha256',
  'storage_size_bytes', 'storage_content_type', 'storage_uploaded_at',
];

test('gravacao dupla, leitura igual e reenvio', async () => {
  const bytes = Buffer.from('%PDF-1.1\nprovix teste\n');
  const dataUri = `data:application/pdf;base64,${bytes.toString('base64')}`;
  const estado = {
    colunas: COLUNAS,
    row: {
      id: 900000002,
      created_at: new Date(),
      boleto_pdf: dataUri,
      storage_key: null,
      storage_sha256: null,
      storage_size_bytes: null,
      storage_content_type: null,
    },
  };
  const { writer, resolver, reenvio } = montar(estado, lerEnv());
  await writer.gravarDataUri('bflink', estado.row.id, dataUri);
  assert.ok(estado.row.storage_key);
  const antes = { boleto_pdf: dataUri, has_boleto_pdf: true };
  const lido = await resolver.origem('bflink', estado.row.id, dataUri);
  const depois = { boleto_pdf: lido, has_boleto_pdf: Boolean(lido) };
  assert.deepEqual(Object.keys(antes), Object.keys(depois));
  assert.equal(depois.boleto_pdf, antes.boleto_pdf);
  estado.row.storage_key = null;
  const resultado = await reenvio.executar();
  assert.equal(resultado.enviados, 1);
  assert.equal(resultado.falhas, 0);
  assert.ok(estado.row.storage_key);
});

test('garage inacessivel nao derruba a gravacao e a leitura volta para a coluna', async () => {
  const bytes = Buffer.from('%PDF-1.1\nprovix teste\n');
  const dataUri = `data:application/pdf;base64,${bytes.toString('base64')}`;
  const valores = lerEnv();
  valores.S3_ENDPOINT = 'http://127.0.0.1:9';
  const estado = {
    colunas: COLUNAS,
    row: {
      id: 900000003,
      created_at: new Date(),
      boleto_pdf: dataUri,
      storage_key: 'bflink/boletos/2026/10/900000003.pdf',
      storage_content_type: 'application/pdf',
    },
  };
  const { writer, resolver } = montar(estado, valores);
  const inicio = Date.now();
  await writer.gravarDataUri('bflink', estado.row.id, dataUri);
  const lido = await resolver.origem('bflink', estado.row.id, dataUri);
  const ms = Date.now() - inicio;
  assert.equal(lido, dataUri);
  assert.ok(ms < 20000, `ms=${ms}`);
});
