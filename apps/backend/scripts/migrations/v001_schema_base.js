/**
 * Provix — Migration Master v001
 * Cria schema completo para novos provedores (modulos ate 10.1)
 *
 * USO:
 *   node scripts/migrations/v001_schema_base.js                    # init tabelas de controle
 *   node scripts/migrations/v001_schema_base.js --slug=novoisp       # schema novo provedor
 *   node scripts/migrations/v001_schema_base.js --slug=bflink --register-only
 *   node scripts/migrations/v001_schema_base.js --register-all     # marca provedores existentes
 *   node scripts/migrations/v001_schema_base.js --all               # pendentes sem v001
 */
const { getConnection } = require('./lib/connection');
const {
  VERSION,
  ensureControlTables,
  registerV001Version,
  registerMigration,
} = require('./lib/control-tables');
const { createSchema } = require('./lib/create-schema');

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const registerOnly = args.includes('--register-only');
const registerAll = args.includes('--register-all');
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function getPendingSlugs(conn) {
  const [rows] = await conn.query(
    `
    SELECT p.slug FROM provix_core.providers p
    WHERE p.status IN ('active','trial')
      AND NOT EXISTS (
        SELECT 1 FROM provix_core.schema_migrations sm
        WHERE sm.slug = p.slug AND sm.version = ? AND sm.status = 'success'
      )
  `,
    [VERSION],
  );
  return rows.map((r) => r.slug);
}

async function processSlug(conn, slug, skipSchema) {
  try {
    if (!skipSchema) {
      await createSchema(conn, slug);
    }
    await registerMigration(conn, slug, VERSION, 'success');
    console.log(`OK: ${slug}`);
    return { slug, status: 'success' };
  } catch (err) {
    await registerMigration(conn, slug, VERSION, 'error', err.message);
    console.error(`ERRO: ${slug} — ${err.message}`);
    return { slug, status: 'error', error: err.message };
  }
}

async function run() {
  const conn = await getConnection();

  await ensureControlTables(conn);
  await registerV001Version(conn);
  await registerMigration(conn, 'bflink', VERSION, 'success');

  let slugs = [];

  if (registerAll) {
    slugs = await getActiveSlugs(conn);
    console.log(`Registrando v001 para provedores existentes: ${slugs.join(', ')}`);
    for (const slug of slugs) {
      await registerMigration(conn, slug, VERSION, 'success');
      console.log(`Registrado: ${slug}`);
    }
  } else if (targetSlug) {
    slugs = [targetSlug];
    await processSlug(conn, targetSlug, registerOnly);
  } else if (runAll) {
    slugs = await getPendingSlugs(conn);
    if (!slugs.length) {
      console.log('Nenhum provedor pendente para v001.');
    }
    for (const slug of slugs) {
      await processSlug(conn, slug, false);
    }
  } else {
    console.log('Tabelas de controle criadas. v001 registrada. bflink marcado como aplicado.');
    console.log('Use --slug=, --register-all ou --all para continuar.');
  }

  await conn.end();
  console.log('\nMigration master v001 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
