/**
 * Provix — Migration v031 — Pool de IP fixo por NAS
 *
 * USO:
 *   node scripts/migrations/v031_nas_fixed_ip_pool.js --slug=bflink
 *   node scripts/migrations/v031_nas_fixed_ip_pool.js --slug=superget
 *   node scripts/migrations/v031_nas_fixed_ip_pool.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v031';
const SCRIPT_PATH = 'scripts/migrations/v031_nas_fixed_ip_pool.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v031 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`nas\`
      ADD COLUMN IF NOT EXISTS \`fixed_ip_range_start\` VARCHAR(15) NULL
        COMMENT 'Inicio da faixa de IP fixo PPPoE deste NAS' AFTER \`vpn_tunnel_ip\`,
      ADD COLUMN IF NOT EXISTS \`fixed_ip_range_end\` VARCHAR(15) NULL
        COMMENT 'Fim da faixa de IP fixo PPPoE deste NAS' AFTER \`fixed_ip_range_start\`
  `);
  console.log('  OK: nas.fixed_ip_range_start, nas.fixed_ip_range_end');

  console.log(`\n  v031 aplicada com sucesso em: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [VERSION, 'Pool de IP fixo por NAS — faixa configuravel em nas', SCRIPT_PATH],
  );

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const [providers] = await conn.query(
      `SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')`,
    );
    slugs = providers.map((p) => p.slug);
  } else {
    console.log('Uso: node v031_nas_fixed_ip_pool.js --slug=bflink | --slug=superget | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor para v031.');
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
    } catch (err) {
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'failed', ?)
        ON DUPLICATE KEY UPDATE status = 'failed', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
      console.error(`  ERRO em ${slug}: ${err.message}`);
    }
  }

  await conn.end();
  console.log('\nv031 concluida.');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
