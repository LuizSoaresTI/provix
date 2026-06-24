/**
 * Provix — Migration v025
 * contracts.status_changed_at — data da ultima mudanca real de status
 *
 * USO:
 *   node scripts/migrations/v025_contracts_status_changed_at.js --slug=bflink
 *   node scripts/migrations/v025_contracts_status_changed_at.js --slug=superget
 *   node scripts/migrations/v025_contracts_status_changed_at.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v025';
const SCRIPT_PATH = 'scripts/migrations/v025_contracts_status_changed_at.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v025 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`contracts\`
      ADD COLUMN IF NOT EXISTS \`status_changed_at\` DATETIME NULL
        COMMENT 'Data da ultima mudanca real de status'
      AFTER \`updated_at\`
  `);
  console.log('  OK: contracts.status_changed_at');

  const [backfillResult] = await conn.query(`
    UPDATE \`${schema}\`.\`contracts\`
    SET \`status_changed_at\` = \`updated_at\`
    WHERE \`status_changed_at\` IS NULL
  `);
  const backfilled = backfillResult.affectedRows ?? 0;
  console.log(`  OK: backfill status_changed_at = updated_at (${backfilled} registro(s))`);

  const [sample] = await conn.query(
    `SELECT COUNT(*) AS total,
            SUM(status_changed_at IS NOT NULL) AS with_status_changed_at
     FROM \`${schema}\`.\`contracts\``,
  );
  console.log(
    `  Verificacao: ${sample[0].total} contrato(s), ${sample[0].with_status_changed_at} com status_changed_at preenchido`,
  );

  console.log(`\n  v025 aplicada com sucesso em: ${schema}`);
  return backfilled;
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
      'contracts.status_changed_at — data da ultima mudanca real de status',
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
      'Uso: node v025_contracts_status_changed_at.js --slug=bflink | --slug=superget | --all',
    );
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v025.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  const backfillCounts = {};

  for (const slug of slugs) {
    try {
      backfillCounts[slug] = await applyToSchema(conn, slug);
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
  console.log('\nMigration v025 concluida!');
  console.log('Backfill:', JSON.stringify(backfillCounts));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
