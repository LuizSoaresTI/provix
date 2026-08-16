/**
 * Provix — Migration v048
 * RADIUS compartilhado: ENUM nas.type += 'radius_nas' nos schemas de provider
 * e schema compartilhado provix_radius (nas/radcheck/radreply/radacct/radpostauth).
 *
 * USO:
 *   node scripts/migrations/v048_radius_support.js --slug=bflink
 *   node scripts/migrations/v048_radius_support.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v048';
const SCRIPT_PATH = 'scripts/migrations/v048_radius_support.js';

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

async function getColumnType(conn, schema, table, column) {
  const [rows] = await conn.query(
    `
    SELECT COLUMN_TYPE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
    LIMIT 1
  `,
    [schema, table, column],
  );
  return rows.length ? String(rows[0].COLUMN_TYPE || '') : null;
}

async function applyRadiusSchema(conn) {
  console.log('\nAplicando v048 em: provix_radius');

  await conn.query(`
    CREATE DATABASE IF NOT EXISTS \`provix_radius\`
      CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);
  console.log('  OK: CREATE DATABASE provix_radius');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_radius\`.\`nas\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`nasname\` VARCHAR(128) NOT NULL COMMENT 'IP do NAS, ex: 10.0.0.165',
      \`shortname\` VARCHAR(32) NOT NULL,
      \`type\` VARCHAR(30) NOT NULL DEFAULT 'other',
      \`secret\` VARCHAR(255) NOT NULL,
      \`description\` VARCHAR(200) NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_nasname\` (\`nasname\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: provix_radius.nas');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_radius\`.\`radcheck\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`provider_slug\` VARCHAR(100) NOT NULL,
      \`username\` VARCHAR(64) NOT NULL,
      \`attribute\` VARCHAR(64) NOT NULL DEFAULT 'Cleartext-Password',
      \`op\` CHAR(2) NOT NULL DEFAULT ':=',
      \`value\` VARCHAR(253) NOT NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_username_slug\` (\`username\`, \`provider_slug\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: provix_radius.radcheck');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_radius\`.\`radreply\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`provider_slug\` VARCHAR(100) NOT NULL,
      \`username\` VARCHAR(64) NOT NULL,
      \`attribute\` VARCHAR(64) NOT NULL,
      \`op\` CHAR(2) NOT NULL DEFAULT '=',
      \`value\` VARCHAR(253) NOT NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_username_slug\` (\`username\`, \`provider_slug\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: provix_radius.radreply');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_radius\`.\`radacct\` (
      \`radacctid\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`provider_slug\` VARCHAR(100) NOT NULL,
      \`acctsessionid\` VARCHAR(64) NOT NULL,
      \`acctuniqueid\` VARCHAR(32) NOT NULL,
      \`username\` VARCHAR(64) NOT NULL,
      \`nasipaddress\` VARCHAR(45) NOT NULL,
      \`nasportid\` VARCHAR(32) NULL,
      \`nasporttype\` VARCHAR(32) NULL,
      \`acctstarttime\` DATETIME NULL,
      \`acctstoptime\` DATETIME NULL,
      \`acctsessiontime\` INT UNSIGNED NULL,
      \`acctinputoctets\` BIGINT NULL,
      \`acctoutputoctets\` BIGINT NULL,
      \`framedipaddress\` VARCHAR(45) NULL,
      \`acctterminatecause\` VARCHAR(64) NULL,
      \`calledstationid\` VARCHAR(64) NULL,
      \`callingstationid\` VARCHAR(64) NULL,
      PRIMARY KEY (\`radacctid\`),
      UNIQUE KEY \`uq_acctuniqueid\` (\`acctuniqueid\`),
      KEY \`idx_username_slug\` (\`username\`, \`provider_slug\`),
      KEY \`idx_nasipaddress\` (\`nasipaddress\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: provix_radius.radacct');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_radius\`.\`radpostauth\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`provider_slug\` VARCHAR(100) NULL,
      \`username\` VARCHAR(64) NOT NULL,
      \`pass\` VARCHAR(64) NOT NULL DEFAULT '',
      \`reply\` VARCHAR(32) NOT NULL,
      \`authdate\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: provix_radius.radpostauth');
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v048 em: ${schema}`);

  if (!(await tableExists(conn, schema, 'nas'))) {
    throw new Error('Tabela nas nao encontrada');
  }

  const typeCol = (await getColumnType(conn, schema, 'nas', 'type')) || '';
  if (!typeCol.toLowerCase().includes("'radius_nas'")) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`nas\`
        MODIFY COLUMN \`type\` ENUM('mikrotik_api','mikrotik_radius','huawei','cisco','juniper','radius_nas')
        NOT NULL DEFAULT 'mikrotik_api'
    `);
    console.log("  OK: nas.type (MODIFY — 'radius_nas' adicionado ao ENUM)");
  } else {
    console.log("  SKIP: nas.type ja inclui 'radius_nas'");
  }

  console.log(`\n  v048 aplicada com sucesso em: ${schema}`);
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
      "RADIUS compartilhado — ENUM nas.type += 'radius_nas' e schema provix_radius",
      SCRIPT_PATH,
    ],
  );

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    slugs = await getActiveSlugs(conn);
  } else {
    console.log('Uso: node v048_radius_support.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v048.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  try {
    await applyRadiusSchema(conn);
  } catch (err) {
    console.error(`ERRO: provix_radius — ${err.message}`);
    await conn.end();
    process.exit(1);
  }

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
  console.log('\nMigration v048 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
