/**
 * Provix — Migration v076
 * messaging_alert_rules.attach_boleto — opt-in para anexar PDF do boleto no aviso
 *
 * USO:
 *   node scripts/migrations/v076_messaging_alert_attach_boleto.js --slug=bflink
 *   node scripts/migrations/v076_messaging_alert_attach_boleto.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v076';
const SCRIPT_PATH = 'scripts/migrations/v076_messaging_alert_attach_boleto.js';
const DESCRIPTION =
  'messaging_alert_rules.attach_boleto — opt-in para anexar PDF do boleto';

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

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}.messaging_alert_rules`);

  if (!(await columnExists(conn, schema, 'messaging_alert_rules', 'attach_boleto'))) {
    await conn.query(
      `ALTER TABLE \`${schema}\`.\`messaging_alert_rules\`
       ADD COLUMN \`attach_boleto\` TINYINT(1) NOT NULL DEFAULT 0
       AFTER \`pop_ids\``,
    );
    console.log('  OK: ADD COLUMN attach_boleto');
  } else {
    console.log('  SKIP: attach_boleto ja existe');
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v076_messaging_alert_attach_boleto.js --slug=bflink | --all');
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

  const slugs = targetSlug ? [targetSlug] : await getActiveSlugs(conn);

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
