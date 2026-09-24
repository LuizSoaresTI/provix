/**
 * Provix — Migration v083
 * Caixa por usuario do financeiro — baixa manual entra no caixa do operador
 * e continua no caixa geral da empresa (fatura paga).
 *
 * USO:
 *   node scripts/migrations/v083_user_cashboxes.js --slug=superget
 *   node scripts/migrations/v083_user_cashboxes.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v083';
const SCRIPT_PATH = 'scripts/migrations/v083_user_cashboxes.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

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

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}`);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_user_cashboxes\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`user_name\` VARCHAR(150) NOT NULL,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_fin_user_cashboxes_user\` (\`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: fin_user_cashboxes');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_user_cashbox_entries\` (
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
  `);
  console.log('  OK: fin_user_cashbox_entries');

  const [users] = await conn.query(
    `
    SELECT id, name, role, permissions
    FROM \`${schema}\`.\`isp_users\`
    WHERE COALESCE(active, is_active) = 1
    `,
  );

  let created = 0;
  for (const user of users) {
    if (!hasFinancialAccess(user.role, user.permissions)) continue;
    const [result] = await conn.query(
      `
      INSERT INTO \`${schema}\`.\`fin_user_cashboxes\` (\`user_id\`, \`user_name\`)
      VALUES (?, ?)
      ON DUPLICATE KEY UPDATE \`user_name\` = VALUES(\`user_name\`)
      `,
      [user.id, user.name],
    );
    if (result.affectedRows === 1) created += 1;
  }
  console.log(`  OK: caixas de usuarios financeiros — ${created} novos`);

  const [backfill] = await conn.query(
    `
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
    `,
  );
  console.log(`  OK: historico de baixas manuais — ${backfill.affectedRows || 0} lancamentos`);
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v083_user_cashboxes.js --slug=superget | --all');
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
    [VERSION, 'caixa por usuario financeiro + lancamento na baixa manual', SCRIPT_PATH],
  );

  const slugs = targetSlug ? [targetSlug] : await getActiveSlugs(conn);
  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v083.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await apply(conn, slug);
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
