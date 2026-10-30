const assert = require('assert');
const { test } = require('node:test');
const { buildStorageKey } = require('../../dist/common/storage/storage-key');
const { lerBoletoPdf } = require('../../dist/common/storage/boleto-pdf');
const { StorageService } = require('../../dist/common/storage/storage.service');
const { StorageDesligadoError, StorageKeyError } = require('../../dist/common/storage/storage.error');

function config(valores) {
  return { get: (chave) => valores[chave] };
}

test('buildKey monta slug, tipo, ano e mes', () => {
  const key = buildStorageKey('bflink', 'boletos', 42, new Date('2026-06-15T15:00:00Z'), 'pdf');
  assert.strictEqual(key, 'bflink/boletos/2026/06/42.pdf');
});

test('buildKey aceita documentos e comprovantes', () => {
  const data = new Date('2026-01-02T15:00:00Z');
  assert.strictEqual(
    buildStorageKey('superget_ref', 'documentos', '7', data, 'png'),
    'superget_ref/documentos/2026/01/7.png',
  );
  assert.strictEqual(
    buildStorageKey('qa-hyphen', 'comprovantes', 8, data, 'jpg'),
    'qa-hyphen/comprovantes/2026/01/8.jpg',
  );
});

test('buildKey rejeita slug com barra ou reticencias', () => {
  const data = new Date('2026-06-15T15:00:00Z');
  assert.throws(() => buildStorageKey('../bflink', 'boletos', 1, data, 'pdf'), StorageKeyError);
  assert.throws(() => buildStorageKey('a/b', 'boletos', 1, data, 'pdf'), StorageKeyError);
  assert.throws(() => buildStorageKey('..', 'boletos', 1, data, 'pdf'), StorageKeyError);
});

test('buildKey rejeita tipo, id e extensao invalidos', () => {
  const data = new Date('2026-06-15T15:00:00Z');
  assert.throws(() => buildStorageKey('bflink', 'outros', 1, data, 'pdf'), StorageKeyError);
  assert.throws(() => buildStorageKey('bflink', 'boletos', 0, data, 'pdf'), StorageKeyError);
  assert.throws(() => buildStorageKey('bflink', 'boletos', -1, data, 'pdf'), StorageKeyError);
  assert.throws(() => buildStorageKey('bflink', 'boletos', 1, data, '.pdf'), StorageKeyError);
  assert.throws(() => buildStorageKey('bflink', 'boletos', 1, data, 'pdf/x'), StorageKeyError);
});

test('data URI vira bytes e URL https e externa', () => {
  const bytes = Buffer.from('provix-teste');
  const lido = lerBoletoPdf(`data:application/pdf;base64,${bytes.toString('base64')}`);
  assert.strictEqual(lido.origem, 'arquivo');
  assert.strictEqual(lido.contentType, 'application/pdf');
  assert.deepStrictEqual(lido.buffer, bytes);
  assert.deepStrictEqual(lerBoletoPdf('https://exemplo.invalid/boleto.pdf'), { origem: 'externo' });
  assert.deepStrictEqual(lerBoletoPdf('http://exemplo.invalid/boleto.pdf'), { origem: 'externo' });
});

test('storage desligado nao chama a rede', async () => {
  const servico = new StorageService(config({ STORAGE_ENABLED: 'false' }));
  servico.onModuleInit();
  assert.strictEqual(servico.isEnabledFor('bflink'), false);
  assert.strictEqual(servico.isEnabledFor('../bflink'), false);
  const inicio = Date.now();
  await assert.rejects(() => servico.put('bflink/boletos/2026/06/1.pdf', Buffer.from('x'), 'application/pdf'), StorageDesligadoError);
  assert.ok(Date.now() - inicio < 500);
});

test('lista vazia nao habilita e asterisco habilita o slug valido', () => {
  const vazio = new StorageService(config({
    STORAGE_ENABLED: 'true',
    STORAGE_PROVIDERS: '',
    S3_ENDPOINT: 'http://127.0.0.1:3900',
    S3_REGION: 'garage',
    S3_BUCKET: 'provix-arquivos',
    S3_ACCESS_KEY_ID: 'teste',
    S3_SECRET_ACCESS_KEY: 'teste',
    S3_FORCE_PATH_STYLE: 'true',
  }));
  assert.strictEqual(vazio.isEnabledFor('bflink'), false);
  const todos = new StorageService(config({
    STORAGE_ENABLED: 'true',
    STORAGE_PROVIDERS: '*',
    S3_ENDPOINT: 'http://127.0.0.1:3900',
    S3_REGION: 'garage',
    S3_BUCKET: 'provix-arquivos',
    S3_ACCESS_KEY_ID: 'teste',
    S3_SECRET_ACCESS_KEY: 'teste',
    S3_FORCE_PATH_STYLE: 'true',
  }));
  assert.strictEqual(todos.isEnabledFor('bflink'), true);
  assert.strictEqual(todos.isEnabledFor('../bflink'), false);
  const um = new StorageService(config({
    STORAGE_ENABLED: 'true',
    STORAGE_PROVIDERS: 'bflink, superget_ref',
    S3_ENDPOINT: 'http://127.0.0.1:3900',
    S3_REGION: 'garage',
    S3_BUCKET: 'provix-arquivos',
    S3_ACCESS_KEY_ID: 'teste',
    S3_SECRET_ACCESS_KEY: 'teste',
    S3_FORCE_PATH_STYLE: 'true',
  }));
  assert.strictEqual(um.isEnabledFor('bflink'), true);
  assert.strictEqual(um.isEnabledFor('outro'), false);
});
