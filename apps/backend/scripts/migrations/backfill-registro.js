/**
 * Backfill do registro. Nao cria objeto e nao altera linha existente.
 * Padrao: --dry-run. Gravacao so com --executar.
 * PROVIX_REPLICA=1 recusa --executar.
 *
 * --incluir-dml tambem registra sem_registro_dml (nao ha DDL a aplicar).
 * Versao ausente em schema_migration_versions e apenas informada.
 */
const { getConnection } = require('./lib/connection');
const manifest = require('./manifest/objetos-esperados.json');
const {
  coreSchema,
  ispSchema,
  physicalSchema,
  loadSnapshot,
  classifyCell,
  loadRegistry,
  loadCatalog,
} = require('./lib/schema-presence');

function argValue(name) {
  const hit = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : null;
}

async function listSlugs(conn, only) {
  if (only) return [only];
  const core = coreSchema();
  const [rows] = await conn.query(
    `SELECT slug FROM \`${core}\`.\`providers\` WHERE status IN ('active', 'trial') ORDER BY slug`,
  );
  return rows.map((row) => row.slug);
}

async function main() {
  const executar = process.argv.includes('--executar');
  const incluirDml = process.argv.includes('--incluir-dml');
  const only = argValue('schema');
  const replica = process.env.PROVIX_REPLICA === '1';
  if (executar && replica) {
    console.error('PROVIX_REPLICA=1 recusa --executar');
    process.exit(2);
  }
  const dryRun = !executar;
  const conn = await getConnection();
  if (replica || dryRun) await conn.query('SET SESSION TRANSACTION READ ONLY');
  const slugs = await listSlugs(conn, only);
  const versions = Object.entries(manifest.versions)
    .filter(([, entry]) => !entry.example)
    .map(([version, entry]) => ({ version, ...entry }));
  const registry = await loadRegistry(conn);
  const catalog = await loadCatalog(conn);
  const schemaNames = new Set();
  for (const slug of slugs) {
    for (const entry of versions) {
      for (const check of entry.objects) schemaNames.add(physicalSchema(check.scope, slug));
    }
    schemaNames.add(ispSchema(slug));
  }
  const snapshot = await loadSnapshot(conn, [...schemaNames]);
  const core = coreSchema();
  let inserts = 0;
  const catalogoAusente = new Set();

  for (const slug of slugs) {
    for (const entry of versions) {
      const registered = registry.get(`${slug}|${entry.version}`) === 'success';
      const classe = classifyCell(registered, entry.objects, snapshot, slug);
      const wants =
        classe === 'objetos_sem_registro' || (incluirDml && classe === 'sem_registro_dml');
      if (!wants) continue;
      if (!catalog.has(entry.version)) {
        catalogoAusente.add(entry.version);
        console.log(`catalogo_ausente version=${entry.version} slug=${slug} acao=nao_inserir_catalogo`);
      }
      console.log(`${dryRun ? 'DRY' : 'INSERT'} registro slug=${slug} version=${entry.version} classe=${classe}`);
      if (!dryRun) {
        const [existing] = await conn.query(
          `SELECT status FROM \`${core}\`.\`schema_migrations\` WHERE slug = ? AND version = ? LIMIT 1`,
          [slug, entry.version],
        );
        if (existing.length) {
          console.log(`SKIP linha_existente slug=${slug} version=${entry.version} status=${existing[0].status}`);
          continue;
        }
        await conn.query(
          `INSERT INTO \`${core}\`.\`schema_migrations\` (slug, version, status) VALUES (?, ?, 'success')`,
          [slug, entry.version],
        );
        inserts += 1;
      } else {
        inserts += 1;
      }
    }
  }

  await conn.end();
  console.log(
    `resumo dry_run=${dryRun ? 'sim' : 'nao'} linhas=${inserts} catalogo_ausente=${[...catalogoAusente].join(',') || 'nenhum'}`,
  );
}

main().catch((err) => {
  console.error(`ERRO ${err.message}`);
  process.exit(1);
});
