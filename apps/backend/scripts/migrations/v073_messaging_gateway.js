/**
 * Provix — Migration v073
 * Gateway de Mensageria (SMS):
 *   messaging_configs      — contas de mensageria (driver + config JSON + finalidades)
 *   messaging_alert_rules  — regras de aviso automatico (dias antes/depois do vencimento)
 *   messaging_logs         — historico de envios
 *   contracts.messaging_disabled TINYINT(1) NOT NULL DEFAULT 0 — opt-out por contrato
 *
 * A coluna channel usa ENUM('sms') — WhatsApp entra em migration futura.
 *
 * USO:
 *   node scripts/migrations/v073_messaging_gateway.js --slug=bflink
 *   node scripts/migrations/v073_messaging_gateway.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v073';
const SCRIPT_PATH = 'scripts/migrations/v073_messaging_gateway.js';
const DESCRIPTION =
  'Gateway de Mensageria (SMS) — messaging_configs, messaging_alert_rules, messaging_logs, contracts.messaging_disabled';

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

async function createMessagingConfigs(conn, schema) {
  if (await tableExists(conn, schema, 'messaging_configs')) {
    console.log('  SKIP: messaging_configs ja existe');
    return;
  }

  await conn.query(`
    CREATE TABLE \`${schema}\`.\`messaging_configs\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`channel\` ENUM('sms') NOT NULL DEFAULT 'sms',
      \`driver\` VARCHAR(50) NOT NULL,
      \`apelido\` VARCHAR(100) DEFAULT NULL,
      \`config\` TEXT NOT NULL COMMENT 'JSON com parametros do driver (url, method, set_to, set_msg, set_contrato, headers)',
      \`interval_seconds\` SMALLINT UNSIGNED NOT NULL DEFAULT 5,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`is_default\` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Default em seletor de UI',
      \`is_default_fallback\` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Default em disparo automatico sem seletor',
      \`purpose_billing\` TINYINT(1) NOT NULL DEFAULT 1,
      \`purpose_occurrence\` TINYINT(1) NOT NULL DEFAULT 0,
      \`purpose_password_recovery\` TINYINT(1) NOT NULL DEFAULT 0,
      \`normalize_message\` TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Remove acentos/especiais (GSM 7-bit)',
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      \`deleted_at\` DATETIME DEFAULT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_msgcfg_active\` (\`active\`),
      KEY \`idx_msgcfg_purpose_billing\` (\`purpose_billing\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: CREATE TABLE messaging_configs');
}

async function createMessagingAlertRules(conn, schema) {
  if (await tableExists(conn, schema, 'messaging_alert_rules')) {
    console.log('  SKIP: messaging_alert_rules ja existe');
    return;
  }

  await conn.query(`
    CREATE TABLE \`${schema}\`.\`messaging_alert_rules\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`messaging_config_id\` INT UNSIGNED NOT NULL,
      \`description\` VARCHAR(150) NOT NULL,
      \`days_offset\` SMALLINT NOT NULL COMMENT 'Negativo=antes do vencimento, positivo=depois',
      \`message_template\` TEXT NOT NULL,
      \`contract_statuses\` VARCHAR(100) NOT NULL DEFAULT 'active' COMMENT 'CSV de status de contrato',
      \`weekdays\` VARCHAR(20) DEFAULT NULL COMMENT 'CSV 1-7, NULL = todos os dias',
      \`pop_ids\` TEXT DEFAULT NULL COMMENT 'CSV de pop_id, NULL = todos os POPs',
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_mar_config\` (\`messaging_config_id\`),
      KEY \`idx_mar_active\` (\`active\`),
      CONSTRAINT \`fk_mar_config\` FOREIGN KEY (\`messaging_config_id\`)
        REFERENCES \`${schema}\`.\`messaging_configs\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: CREATE TABLE messaging_alert_rules');
}

async function createMessagingLogs(conn, schema) {
  if (await tableExists(conn, schema, 'messaging_logs')) {
    console.log('  SKIP: messaging_logs ja existe');
    return;
  }

  await conn.query(`
    CREATE TABLE \`${schema}\`.\`messaging_logs\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`messaging_config_id\` INT UNSIGNED DEFAULT NULL,
      \`purpose\` VARCHAR(30) NOT NULL COMMENT 'billing|occurrence|manual|bulk|password_recovery',
      \`contract_id\` INT UNSIGNED DEFAULT NULL,
      \`invoice_id\` INT UNSIGNED DEFAULT NULL,
      \`client_id\` INT UNSIGNED DEFAULT NULL,
      \`destination\` VARCHAR(20) NOT NULL,
      \`message\` TEXT NOT NULL,
      \`status\` ENUM('queued','sent','failed') NOT NULL DEFAULT 'queued',
      \`provider_response\` TEXT DEFAULT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_mlog_config\` (\`messaging_config_id\`),
      KEY \`idx_mlog_contract\` (\`contract_id\`),
      KEY \`idx_mlog_created\` (\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: CREATE TABLE messaging_logs');
}

async function addContractsMessagingDisabled(conn, schema) {
  if (await columnExists(conn, schema, 'contracts', 'messaging_disabled')) {
    console.log('  SKIP: contracts.messaging_disabled ja existe');
    return;
  }

  // AFTER skip_auto_billing (v062). Se o provedor ainda nao tem a v062,
  // a coluna entra no fim da tabela — posicao nao altera comportamento.
  const hasSkipAutoBilling = await columnExists(
    conn,
    schema,
    'contracts',
    'skip_auto_billing',
  );
  const position = hasSkipAutoBilling ? ' AFTER `skip_auto_billing`' : '';

  await conn.query(
    `ALTER TABLE \`${schema}\`.\`contracts\`
     ADD COLUMN \`messaging_disabled\` TINYINT(1) NOT NULL DEFAULT 0
     COMMENT 'Se 1, contrato nao recebe mensagens automaticas (opt-out)'${position}`,
  );
  console.log('  OK: ADD COLUMN contracts.messaging_disabled');
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}`);

  await createMessagingConfigs(conn, schema);
  await createMessagingAlertRules(conn, schema);
  await createMessagingLogs(conn, schema);
  await addContractsMessagingDisabled(conn, schema);
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v073_messaging_gateway.js --slug=bflink | --all');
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

  let slugs = [];
  if (targetSlug) {
    slugs = [targetSlug];
  } else {
    slugs = await getActiveSlugs(conn);
  }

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
