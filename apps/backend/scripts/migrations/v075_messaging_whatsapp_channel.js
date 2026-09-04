/**
 * Provix — Migration v075
 * messaging_configs.channel — amplia ENUM para incluir whatsapp
 *
 * USO:
 *   node scripts/migrations/v075_messaging_whatsapp_channel.js --slug=bflink
 *   node scripts/migrations/v075_messaging_whatsapp_channel.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v075';
const SCRIPT_PATH = 'scripts/migrations/v075_messaging_whatsapp_channel.js';
const DESCRIPTION =
  'messaging_configs.channel — ENUM sms + whatsapp';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function tableExists(conn, schema, table) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
    LIMIT 1
  `,
    [schema, table],
  );
  return rows.length > 0;
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}.messaging_configs`);

  if (!(await tableExists(conn, schema, 'messaging_configs'))) {
    throw new Error(`Tabela messaging_configs nao existe em ${schema}`);
  }

  const [cols] = await conn.query(
    `
    SELECT COLUMN_TYPE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'messaging_configs' AND COLUMN_NAME = 'channel'
    LIMIT 1
  `,
    [schema],
  );

  if (!cols.length) {
    throw new Error(`Coluna messaging_configs.channel nao existe em ${schema}`);
  }

  const columnType = String(cols[0].COLUMN_TYPE || '');
  if (columnType.includes("'whatsapp'")) {
    console.log('  SKIP: messaging_configs.channel ja inclui whatsapp');
    return;
  }

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`messaging_configs\`
      MODIFY COLUMN \`channel\` ENUM('sms','whatsapp') NOT NULL DEFAULT 'sms'
  `);
  console.log('  OK: messaging_configs.channel — ENUM sms + whatsapp');
}

async function run() {
  if (!targetSlug && !runAll) {
    console.log('Uso: node v075_messaging_whatsapp_channel.js --slug=bflink | --all');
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
