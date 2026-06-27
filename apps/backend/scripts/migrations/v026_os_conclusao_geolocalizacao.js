/**
 * Provix — Migration v026
 * occurrence_service_orders.completion_latitude / completion_longitude
 *
 * USO:
 *   node scripts/migrations/v026_os_conclusao_geolocalizacao.js --slug=bflink
 *   node scripts/migrations/v026_os_conclusao_geolocalizacao.js --slug=superget
 *   node scripts/migrations/v026_os_conclusao_geolocalizacao.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v026';
const SCRIPT_PATH = 'scripts/migrations/v026_os_conclusao_geolocalizacao.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v026 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`occurrence_service_orders\`
      ADD COLUMN IF NOT EXISTS \`completion_latitude\` DECIMAL(10,7) NULL
        COMMENT 'Latitude capturada ao fechar a OS'
      AFTER \`closed_at\`
  `);
  console.log('  OK: occurrence_service_orders.completion_latitude');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`occurrence_service_orders\`
      ADD COLUMN IF NOT EXISTS \`completion_longitude\` DECIMAL(10,7) NULL
        COMMENT 'Longitude capturada ao fechar a OS'
      AFTER \`completion_latitude\`
  `);
  console.log('  OK: occurrence_service_orders.completion_longitude');

  const [sample] = await conn.query(
    `SHOW COLUMNS FROM \`${schema}\`.\`occurrence_service_orders\`
     WHERE Field IN ('completion_latitude', 'completion_longitude')`,
  );
  console.log(`  Verificacao: ${sample.length} coluna(s) de conclusao geo presentes`);

  console.log(`\n  v026 aplicada com sucesso em: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [
      VERSION,
      'occurrence_service_orders — geolocalizacao de conclusao da OS',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const [providers] = await conn.query(
      `
      SELECT p.slug FROM provix_core.providers p
      WHERE p.status IN ('active', 'trial')
        AND NOT EXISTS (
          SELECT 1 FROM provix_core.schema_migrations sm
          WHERE sm.slug COLLATE utf8mb4_unicode_ci = p.slug AND sm.version = ? AND sm.status = 'success'
        )
    `,
      [VERSION],
    );
    slugs = providers.map((p) => p.slug);
  } else {
    console.log(
      'Uso: node v026_os_conclusao_geolocalizacao.js --slug=bflink | --slug=superget | --all',
    );
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v026.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await applyToSchema(conn, slug);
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
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
      console.error(`ERRO: ${slug} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('\nMigration v026 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
