/**
 * Provix — Migration v074
 * messaging_logs.alert_rule_id — rastreabilidade do aviso automatico
 *
 * USO:
 *   node scripts/migrations/v074_messaging_alert_rule_id.js --slug=bflink
 *   node scripts/migrations/v074_messaging_alert_rule_id.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v074';
const SCRIPT_PATH = 'scripts/migrations/v074_messaging_alert_rule_id.js';
const DESCRIPTION =
  'messaging_logs.alert_rule_id — rastreabilidade de avisos automaticos por regra';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function columnExists(conn, schema, table, column) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
    LIMIT 1
  `,
    [schema, table, column],
  );
  return rows.length > 0;
}

async function indexExists(conn, schema, table, indexName) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?
    LIMIT 1
  `,
    [schema, table, indexName],
  );
  return rows.length > 0;
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}.messaging_logs`);

  if (!(await columnExists(conn, schema, 'messaging_logs', 'alert_rule_id'))) {
    await conn.query(
      `ALTER TABLE \`${schema}\`.\`messaging_logs\`
       ADD COLUMN \`alert_rule_id\` INT UNSIGNED DEFAULT NULL
       AFTER \`messaging_config_id\``,
    );
    console.log('  OK: ADD COLUMN alert_rule_id');
  } else {
    console.log('  SKIP: alert_rule_id ja existe');
  }

  if (!(await indexExists(conn, schema, 'messaging_logs', 'idx_mlog_alert_rule'))) {
    await conn.query(
      `ALTER TABLE \`${schema}\`.\`messaging_logs\`
       ADD KEY \`idx_mlog_alert_rule\` (\`alert_rule_id\`)`,
    );
    console.log('  OK: ADD KEY idx_mlog_alert_rule');
  } else {
    console.log('  SKIP: idx_mlog_alert_rule ja existe');
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v074_messaging_alert_rule_id.js --slug=bflink | --all');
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
    [VERSION, DESCRIPTION, SCRIPT_PATH],
  );

  const slugs = targetSlug
    ? [targetSlug]
    : await getActiveSlugs(conn);

  if (!slugs.length) {
    console.log(`Nenhum provedor pendente para ${VERSION}.`);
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
