/**
 * Provix — Migration v077
 * Envio em lote (SMS/WhatsApp):
 *   messaging_bulk_campaigns  — campanhas
 *   messaging_bulk_recipients — destinatarios materializados
 *
 * USO:
 *   node scripts/migrations/v077_messaging_bulk_campaigns.js --slug=bflink
 *   node scripts/migrations/v077_messaging_bulk_campaigns.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v077';
const SCRIPT_PATH = 'scripts/migrations/v077_messaging_bulk_campaigns.js';
const DESCRIPTION =
  'messaging_bulk_campaigns + messaging_bulk_recipients — envio em lote';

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
  console.log(`\nAplicando ${VERSION} em: ${schema}`);

  if (!(await tableExists(conn, schema, 'messaging_bulk_campaigns'))) {
    await conn.query(`
      CREATE TABLE \`${schema}\`.\`messaging_bulk_campaigns\` (
        \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`messaging_config_id\` INT UNSIGNED NOT NULL,
        \`description\` VARCHAR(150) NOT NULL,
        \`message_template\` TEXT NOT NULL,
        \`contract_statuses\` VARCHAR(100) NOT NULL DEFAULT 'active',
        \`pop_ids\` TEXT DEFAULT NULL,
        \`status\` ENUM('draft','queued','processing','completed','cancelled') NOT NULL DEFAULT 'draft',
        \`total_recipients\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`sent_count\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`failed_count\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`skipped_count\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`created_by_id\` INT UNSIGNED DEFAULT NULL,
        \`created_by_name\` VARCHAR(150) DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`started_at\` DATETIME DEFAULT NULL,
        \`completed_at\` DATETIME DEFAULT NULL,
        \`cancelled_at\` DATETIME DEFAULT NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_mbc_status\` (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('  OK: CREATE TABLE messaging_bulk_campaigns');
  } else {
    console.log('  SKIP: messaging_bulk_campaigns ja existe');
  }

  if (!(await tableExists(conn, schema, 'messaging_bulk_recipients'))) {
    await conn.query(`
      CREATE TABLE \`${schema}\`.\`messaging_bulk_recipients\` (
        \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`campaign_id\` INT UNSIGNED NOT NULL,
        \`contract_id\` INT UNSIGNED NOT NULL,
        \`client_id\` INT UNSIGNED NOT NULL,
        \`destination\` VARCHAR(20) NOT NULL,
        \`client_name\` VARCHAR(150) NOT NULL,
        \`status\` ENUM('pending','sent','failed','skipped') NOT NULL DEFAULT 'pending',
        \`skip_reason\` VARCHAR(100) DEFAULT NULL,
        \`messaging_log_id\` INT UNSIGNED DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`processed_at\` DATETIME DEFAULT NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_mbr_campaign\` (\`campaign_id\`),
        KEY \`idx_mbr_status\` (\`status\`),
        CONSTRAINT \`fk_mbr_campaign\` FOREIGN KEY (\`campaign_id\`)
          REFERENCES \`${schema}\`.\`messaging_bulk_campaigns\` (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('  OK: CREATE TABLE messaging_bulk_recipients');
  } else {
    console.log('  SKIP: messaging_bulk_recipients ja existe');
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log(
      'Uso: node v077_messaging_bulk_campaigns.js --slug=bflink | --all',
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
