/**
 * Verificador somente leitura: matriz migration x schema.
 *
 * Uso:
 *   node scripts/migrations/verify-schemas.js
 *   node scripts/migrations/verify-schemas.js --schema=bflink
 *   node scripts/migrations/verify-schemas.js --json
 *
 * Credencial apenas por ambiente: DB_HOST DB_PORT DB_USER DB_PASS.
 * PROVIX_CORE_SCHEMA e PROVIX_RADIUS_SCHEMA trocam o schema de controle
 * (testes locais). Nao grava.
 */
const { getConnection } = require('./lib/connection');
const manifest = require('./manifest/objetos-esperados.json');
const {
  coreSchema,
  radiusSchema,
  ispSchema,
  physicalSchema,
  loadSnapshot,
  classifyCell,
  objectLabel,
  objectPresent,
  loadRegistry,
} = require('./lib/schema-presence');

function argValue(name) {
  const hit = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : null;
}

async function listSlugs(conn, only) {
  if (only) return [only];
  const [rows] = await conn.query(
    `SELECT SCHEMA_NAME FROM information_schema.SCHEMATA
     WHERE SCHEMA_NAME LIKE 'provix\\_isp\\_%' ESCAPE '\\\\'
     ORDER BY SCHEMA_NAME`,
  );
  return rows
    .map((row) => String(row.SCHEMA_NAME).replace(/^provix_isp_/, ''))
    .filter((slug) => !slug.startsWith('zzteste_'));
}

async function main() {
  const only = argValue('schema');
  const asJson = process.argv.includes('--json');
  const conn = await getConnection();
  await conn.query('SET SESSION TRANSACTION READ ONLY');
  const slugs = await listSlugs(conn, only);
  const versions = Object.entries(manifest.versions)
    .filter(([, entry]) => !entry.example)
    .map(([version, entry]) => ({ version, ...entry }));
  const registry = await loadRegistry(conn);
  const schemaNames = new Set([coreSchema(), radiusSchema()]);
  for (const slug of slugs) {
    schemaNames.add(ispSchema(slug));
    for (const entry of versions) {
      for (const check of entry.objects) schemaNames.add(physicalSchema(check.scope, slug));
    }
  }
  const snapshot = await loadSnapshot(conn, [...schemaNames]);
  await conn.end();

  const counts = {};
  const cells = [];
  for (const slug of slugs) {
    for (const entry of versions) {
      const registered = registry.get(`${slug}|${entry.version}`) === 'success';
      const classe = classifyCell(registered, entry.objects, snapshot, slug);
      counts[classe] = (counts[classe] || 0) + 1;
      const missing = entry.objects
        .filter((check) => !objectPresent(snapshot, check, slug))
        .map(objectLabel);
      cells.push({
        slug,
        version: entry.version,
        classe,
        registro: registered ? 'sim' : 'nao',
        faltam: missing,
      });
    }
  }

  if (asJson) {
    console.log(JSON.stringify({ counts, cells }));
  } else {
    console.log(`[VERIFICADOR] core=${coreSchema()} radius=${radiusSchema()} slugs=${slugs.join(',')}`);
    for (const cell of cells) {
      if (cell.classe === 'ok' || cell.classe === 'ok_dml') continue;
      console.log(
        `celula slug=${cell.slug} version=${cell.version} classe=${cell.classe} registro=${cell.registro} faltam=${cell.faltam.join(',')}`,
      );
    }
    const order = [
      'ok',
      'ok_dml',
      'objetos_sem_registro',
      'registrada_sem_objetos',
      'nao_aplicada',
      'parcial',
      'sem_registro_dml',
    ];
    for (const key of order) console.log(`contagem ${key}=${counts[key] || 0}`);
    console.log(`celulas=${cells.length}`);
  }

  const bad = cells.some((cell) => cell.classe !== 'ok' && cell.classe !== 'ok_dml');
  process.exit(bad ? 1 : 0);
}

main().catch((err) => {
  console.error(`ERRO ${err.message}`);
  process.exit(1);
});
