/**
 * Provix — Migration v002 — Modulo OLT
 * USO:
 *   node scripts/migrations/v002_modulo_olt.js --slug=bflink
 *   node scripts/migrations/v002_modulo_olt.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v002';
const SCRIPT_PATH = 'scripts/migrations/v002_modulo_olt.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`Aplicando v002 em: ${schema}`);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olts\` (
      \`id\`                INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\`              VARCHAR(100) NOT NULL,
      \`model\`             VARCHAR(100) NULL,
      \`ip_address\`        VARCHAR(45) NOT NULL,
      \`ssh_port\`          SMALLINT UNSIGNED NOT NULL DEFAULT 22,
      \`username\`          VARCHAR(100) NOT NULL,
      \`password\`          VARCHAR(255) NOT NULL,
      \`enable_password\`   VARCHAR(255) NULL,
      \`template_provision\` TEXT NULL,
      \`template_remove\`   TEXT NULL,
      \`template_status\`   TEXT NULL,
      \`active\`            TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`contract_onus\` (
      \`id\`              INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\`     INT UNSIGNED NOT NULL,
      \`olt_id\`          INT UNSIGNED NOT NULL,
      \`serial_number\`   VARCHAR(50) NOT NULL,
      \`slot\`            TINYINT UNSIGNED NOT NULL DEFAULT 0,
      \`port\`            TINYINT UNSIGNED NOT NULL,
      \`ont_id\`          SMALLINT UNSIGNED NULL,
      \`lineprofile\`     VARCHAR(50) NULL,
      \`srvprofile\`      VARCHAR(50) NULL,
      \`vlan\`            SMALLINT UNSIGNED NULL,
      \`descricao\`       VARCHAR(255) NULL,
      \`status\`          ENUM('pending','provisioned','removed','error') NOT NULL DEFAULT 'pending',
      \`last_signal\`     DECIMAL(6,2) NULL,
      \`last_check\`      DATETIME NULL,
      \`provision_log\`   TEXT NULL,
      \`created_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_contract_id\` (\`contract_id\`),
      KEY \`idx_serial\` (\`serial_number\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olt_templates\` (
      \`id\`               INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`olt_id\`           INT UNSIGNED NOT NULL,
      \`name\`             VARCHAR(100) NOT NULL,
      \`script_provision\` TEXT NOT NULL,
      \`script_remove\`    TEXT NULL,
      \`active\`           TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\`       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_olt_id\` (\`olt_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  const [cols] = await conn.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'contract_onus' AND COLUMN_NAME = 'template_id'`,
    [schema],
  );
  if (!cols.length) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`contract_onus\`
      ADD COLUMN \`template_id\` INT UNSIGNED NULL COMMENT 'Template usado no provisionamento' AFTER \`olt_id\`
    `);
  }

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`authorized_onus\` (
      \`id\`              INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`olt_id\`          INT UNSIGNED NOT NULL COMMENT 'FK olts.id',
      \`contract_id\`     INT UNSIGNED NULL COMMENT 'FK contracts.id',
      \`sn_onu\`          VARCHAR(50) NOT NULL COMMENT 'Serial Number da ONU',
      \`vlan\`            SMALLINT UNSIGNED NULL,
      \`slot\`            TINYINT UNSIGNED NULL,
      \`port\`            TINYINT UNSIGNED NULL,
      \`ont_id\`          SMALLINT UNSIGNED NULL,
      \`lineprofile\`     VARCHAR(50) NULL,
      \`srvprofile\`      VARCHAR(50) NULL,
      \`template_id\`     INT UNSIGNED NULL COMMENT 'FK olt_templates.id',
      \`template_name\`   VARCHAR(100) NULL COMMENT 'Nome snapshot do template usado',
      \`provisioned_at\`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`status\`          ENUM('active','removed') NOT NULL DEFAULT 'active',
      \`removed_at\`      DATETIME NULL,
      \`created_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_olt_id\` (\`olt_id\`),
      KEY \`idx_contract_id\` (\`contract_id\`),
      KEY \`idx_sn_onu\` (\`sn_onu\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  console.log(`  OK: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(`
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, 'Modulo OLT — tabelas olts e contract_onus', ?, 'testing')
  `, [VERSION, SCRIPT_PATH]);

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const [providers] = await conn.query(`
      SELECT p.slug FROM provix_core.providers p
      WHERE p.status IN ('active', 'trial')
        AND NOT EXISTS (
          SELECT 1 FROM provix_core.schema_migrations sm
          WHERE sm.slug COLLATE utf8mb4_unicode_ci = p.slug AND sm.version = ? AND sm.status = 'success'
        )
    `, [VERSION]);
    slugs = providers.map((p) => p.slug);
  } else {
    console.log('Uso: node v002_modulo_olt.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v002.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await applyToSchema(conn, slug);
      await conn.query(`
        INSERT INTO provix_core.schema_migrations (slug, version, status)
        VALUES (?, ?, 'success')
        ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
      `, [slug, VERSION]);
    } catch (err) {
      await conn.query(`
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `, [slug, VERSION, err.message]);
      console.error(`ERRO: ${slug} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('\nMigration v002 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
