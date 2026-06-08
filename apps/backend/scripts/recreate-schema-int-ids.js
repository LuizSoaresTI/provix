/**
 * Provix — Recriar schema com INT AUTO_INCREMENT
 *
 * ATENCAO: Este script DROPA e RECRIA o schema do provedor.
 * Todos os dados serao perdidos.
 *
 * USO:
 *   cd apps/backend && node scripts/recreate-schema-int-ids.js --slug=bflink
 */
const { getConnection } = require('./migrations/lib/connection');
const { createSchema } = require('./migrations/lib/create-schema');
const { registerMigration } = require('./migrations/lib/control-tables');

const VERSION_V001 = 'v001';
const VERSION_V002 = 'v002';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];

if (!targetSlug) {
  console.error('Uso: node scripts/recreate-schema-int-ids.js --slug=SLUG');
  process.exit(1);
}

async function applyV002Olt(conn, slug) {
  const schema = `provix_isp_${slug}`;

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
      \`template_id\`     INT UNSIGNED NULL,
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

  console.log('  OK: olts + contract_onus + olt_templates (v002)');
}

async function run() {
  const conn = await getConnection();
  const schema = `provix_isp_${targetSlug}`;

  console.log(`\nRecriando schema: ${schema}`);
  console.log('ATENCAO: Todos os dados serao perdidos!\n');

  const [provider] = await conn.query(
    'SELECT slug FROM provix_core.providers WHERE slug = ? LIMIT 1',
    [targetSlug],
  );
  if (!provider.length) {
    console.error(`Provedor '${targetSlug}' nao encontrado em provix_core.providers`);
    await conn.end();
    process.exit(1);
  }

  console.log(`Dropando schema ${schema}...`);
  await conn.query(`DROP DATABASE IF EXISTS \`${schema}\``);

  await createSchema(conn, targetSlug);
  await applyV002Olt(conn, targetSlug);

  await registerMigration(conn, targetSlug, VERSION_V001, 'success');
  await registerMigration(conn, targetSlug, VERSION_V002, 'success');
  console.log('\nMigrations v001 e v002 registradas.');

  await conn.end();
  console.log(`\nSchema ${schema} recriado com sucesso!`);
  console.log('Todos os IDs principais sao INT UNSIGNED AUTO_INCREMENT.');
  console.log(`Admin: login=admin.${targetSlug} / senha=Admin@2026`);
}

run().catch((err) => {
  console.error('ERRO FATAL:', err.message);
  process.exit(1);
});
