/**
 * Integracao do StorageService com o Garage de desenvolvimento.
 * Nao imprime credencial. Uso: node scripts/storage/storage-integracao.js
 * GARAGE_ESPERA_FALHA=1 mede a falha quando o Garage esta parado.
 */
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const { DeleteObjectCommand, S3Client } = require('@aws-sdk/client-s3');
const { StorageService } = require('../../dist/common/storage/storage.service');

function lerEnv(arquivo) {
  const valores = {};
  for (const linha of fs.readFileSync(arquivo, 'utf8').split('\n')) {
    if (!linha || linha.startsWith('#') || !linha.includes('=')) continue;
    const i = linha.indexOf('=');
    valores[linha.slice(0, i)] = linha.slice(i + 1);
  }
  return valores;
}

function configDe(valores) {
  return { get: (chave) => valores[chave] };
}

async function main() {
  const env = lerEnv(path.join(__dirname, '..', '..', '.env'));
  env.STORAGE_ENABLED = 'true';
  env.STORAGE_PROVIDERS = 'bflink';
  const servico = new StorageService(configDe(env));
  const conteudo = Buffer.from('provix storage teste sem dado real\n');
  const esperado = createHash('sha256').update(conteudo).digest('hex');
  const key = servico.buildKey('bflink', 'boletos', 900000001, new Date('2026-10-30T15:00:00Z'), 'pdf');
  const inicio = Date.now();
  if (process.env.GARAGE_ESPERA_FALHA === '1') {
    try {
      await servico.put(key, conteudo, 'application/pdf');
      console.log('falha_tratada=nao');
      process.exit(1);
    } catch (err) {
      const ms = Date.now() - inicio;
      console.log(`falha_tratada=sim nome=${err.name} ms=${ms} dentro_do_timeout=${ms < 20000 ? 'sim' : 'nao'}`);
      process.exit(err.name === 'StorageError' && ms < 20000 ? 0 : 1);
    }
  }
  const gravado = await servico.put(key, conteudo, 'application/pdf');
  const lido = await servico.get(key);
  const fluxo = await servico.getStream(key);
  const pedacos = [];
  for await (const pedaco of fluxo) pedacos.push(pedaco);
  const viaFluxo = Buffer.concat(pedacos);
  const existe = await servico.exists(key);
  const confere = await servico.verify(key, gravado.sha256);
  const confereErrado = await servico.verify(key, '0'.repeat(64));
  const cliente = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    },
  });
  await cliente.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
  const existeDepois = await servico.exists(key);
  console.log(`key=${key}`);
  console.log(`sha256_igual=${gravado.sha256 === esperado && lido.equals(conteudo) && viaFluxo.equals(conteudo) ? 'sim' : 'nao'}`);
  console.log(`size_bytes=${gravado.sizeBytes}`);
  console.log(`exists_antes=${existe ? 'sim' : 'nao'}`);
  console.log(`verify=${confere ? 'sim' : 'nao'}`);
  console.log(`verify_divergente=${confereErrado ? 'sim' : 'nao'}`);
  console.log(`exists_depois=${existeDepois ? 'sim' : 'nao'}`);
  console.log(`ms=${Date.now() - inicio}`);
}

main().catch((err) => {
  console.error(`erro nome=${err.name || 'Error'}`);
  process.exit(1);
});
