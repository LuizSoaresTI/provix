/**
 * Provix — Migration v083
 * fin_user_cashboxes e fin_user_cashbox_entries.
 * O preenchimento de caixas so roda quando as tabelas acabaram de ser criadas
 * nesta execucao; na segunda passagem os objetos ja existem e o DDL nao repete.
 *
 * USO:
 *   node scripts/migrations/v083_user_cashboxes.js --slug=superget
 *   node scripts/migrations/v083_user_cashboxes.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { createTableIfMissing } = require('./lib/ddl-helpers');

function cashboxesSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`fin_user_cashboxes\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`user_name\` VARCHAR(150) NOT NULL,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_fin_user_cashboxes_user\` (\`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

function entriesSql(schema) {
  return `
    CREATE TABLE \`${schema}\`.\`fin_user_cashbox_entries\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`cashbox_id\` INT UNSIGNED NOT NULL,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`invoice_id\` INT UNSIGNED NULL,
      \`client_id\` INT UNSIGNED NULL,
      \`client_name\` VARCHAR(150) NULL,
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`payment_method\` VARCHAR(50) NOT NULL,
      \`description\` VARCHAR(255) NOT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_fin_user_cashbox_entries_invoice\` (\`invoice_id\`),
      KEY \`idx_fin_user_cashbox_entries_cashbox\` (\`cashbox_id\`),
      KEY \`idx_fin_user_cashbox_entries_user\` (\`user_id\`),
      KEY \`idx_fin_user_cashbox_entries_created\` (\`created_at\`),
      CONSTRAINT \`fk_fin_user_cashbox_entries_cashbox\`
        FOREIGN KEY (\`cashbox_id\`) REFERENCES \`${schema}\`.\`fin_user_cashboxes\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
}

function parsePermissions(raw) {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function hasFinancialAccess(role, permissions) {
  if (role === 'admin' || role === 'financial') return true;
  const financial = parsePermissions(permissions)?.financial;
  return Boolean(financial && financial.view);
}

function backfillSql(schema) {
  return `
    INSERT IGNORE INTO \`${schema}\`.\`fin_user_cashbox_entries\`
      (\`cashbox_id\`, \`user_id\`, \`invoice_id\`, \`client_id\`, \`client_name\`,
       \`amount\`, \`payment_method\`, \`description\`, \`created_at\`)
    SELECT
      cb.id,
      i.paid_by_id,
      i.id,
      cl.id,
      cl.name,
      i.total,
      COALESCE(NULLIF(i.payment_method, ''), 'dinheiro'),
      CONCAT('Baixa manual fatura #', i.id, ' — ', cl.name),
      COALESCE(i.paid_at, NOW())
    FROM \`${schema}\`.\`invoices\` i
    INNER JOIN \`${schema}\`.\`fin_user_cashboxes\` cb ON cb.user_id = i.paid_by_id
    INNER JOIN \`${schema}\`.\`clients\` cl ON cl.id = i.client_id
    WHERE i.status = 'paid'
      AND i.paid_by_id IS NOT NULL
  `;
}

runIspMigration({
  version: 'v083',
  description: 'caixa por usuario financeiro',
  scriptPath: 'scripts/migrations/v083_user_cashboxes.js',
  async apply({ conn, slug, schema, exec, dryRun }) {
    const createdBoxes = await createTableIfMissing(conn, schema, 'fin_user_cashboxes', cashboxesSql(schema), { exec });
    await createTableIfMissing(conn, schema, 'fin_user_cashbox_entries', entriesSql(schema), { exec });
    if (!createdBoxes) return;
    const [cols] = await conn.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'isp_users' AND COLUMN_NAME IN ('active', 'is_active')`,
      [schema],
    );
    const present = new Set(cols.map((row) => row.COLUMN_NAME));
    let activeSql = '1=1';
    if (present.has('active') && present.has('is_active')) activeSql = 'COALESCE(`active`, `is_active`) = 1';
    else if (present.has('active')) activeSql = '`active` = 1';
    else if (present.has('is_active')) activeSql = '`is_active` = 1';
    const nameSql = dryRun ? '' : ', `name`';
    const [users] = await conn.query(
      `SELECT \`id\`, \`role\`, \`permissions\`${nameSql} FROM \`${schema}\`.\`isp_users\` WHERE ${activeSql}`,
    );
    const eligible = users.filter((user) => hasFinancialAccess(user.role, user.permissions));
    if (dryRun) {
      console.log(`DRY DML slug=${slug} caixas=${eligible.length} valores_omitidos=sim`);
    } else {
      for (const user of eligible) {
        await conn.query(
          `INSERT INTO \`${schema}\`.\`fin_user_cashboxes\` (\`user_id\`, \`user_name\`)
           VALUES (?, ?)
           ON DUPLICATE KEY UPDATE \`user_name\` = VALUES(\`user_name\`)`,
          [user.id, user.name],
        );
      }
    }
    await exec(backfillSql(schema));
  },
});
