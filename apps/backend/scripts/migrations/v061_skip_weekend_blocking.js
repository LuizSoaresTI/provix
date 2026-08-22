/**
 * Provix — Migration v061
 * schemas provider (isp_settings):
 *   chave skip_weekend_blocking (boolean, default 0).
 *   isp_settings e tabela chave-valor — NAO e coluna nova.
 *
 * USO:
 *   node scripts/migrations/v061_skip_weekend_blocking.js --slug=bflink
 *   node scripts/migrations/v061_skip_weekend_blocking.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v061';
const SCRIPT_PATH = 'scripts/migrations/v061_skip_weekend_blocking.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

const SETTING_KEY = 'skip_weekend_blocking';
const SETTING_VALUE = '0';
const SETTING_TYPE = 'boolean';
const SETTING_DESCRIPTION =
  'Se 1, nao suspende contratos em sabado/domingo';

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}.isp_settings`);

  await conn.query(
    `
    INSERT INTO \`${schema}\`.\`isp_settings\` (\`key\`, \`value\`, \`type\`, \`description\`)
    VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      \`type\` = VALUES(\`type\`),
      \`description\` = VALUES(\`description\`)
  `,
    [SETTING_KEY, SETTING_VALUE, SETTING_TYPE, SETTING_DESCRIPTION],
  );
  console.log(`  OK: ${SETTING_KEY} (default ${SETTING_VALUE}, valor existente preservado)`);
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log(
      'Uso: node v061_skip_weekend_blocking.js --slug=bflink | --all',
    );
    process.exit(1);
  }

  const conn = await getConnection();

  await ensureControlTables(conn);

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [
      VERSION,
      'isp_settings.skip_weekend_blocking — nao suspender no fim de semana',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];
  if (targetSlug) {
    slugs = [targetSlug];
  } else {
    slugs = await getActiveSlugs(conn);
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v061.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await apply(conn, slug);
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status)
        VALUES (?, ?, 'success')
        ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
      `,
        [slug, VERSION],
      );
      console.log(`OK: ${slug}`);
    } catch (err) {
      console.error(`ERRO ${slug}: ${err.message}`);
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
      await conn.end();
      process.exit(1);
    }
  }

  await conn.end();
  console.log(`\nMigration ${VERSION} concluida!`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
