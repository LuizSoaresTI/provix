/**
 * Provix — Migration v012
 * Promessas de pagamento — tabelas payment_promises e provider_settings
 *
 * USO:
 *   node scripts/migrations/v012_promessas_pagamento.js --slug=bflink
 *   node scripts/migrations/v012_promessas_pagamento.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v012';
const SCRIPT_PATH = 'scripts/migrations/v012_promessas_pagamento.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v012 em: ${schema}`);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`payment_promises\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`invoice_id\` INT UNSIGNED NOT NULL,
      \`client_id\` INT UNSIGNED NULL,
      \`promised_date\` DATE NOT NULL,
      \`status\` ENUM('active','fulfilled','expired','cancelled') NOT NULL DEFAULT 'active',
      \`created_by_id\` INT UNSIGNED NULL,
      \`created_by_name\` VARCHAR(150) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`fulfilled_at\` DATETIME NULL,
      \`expired_at\` DATETIME NULL,
      \`cancelled_at\` DATETIME NULL,
      \`cancelled_by_id\` INT UNSIGNED NULL,
      \`cancelled_by_name\` VARCHAR(150) NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`idx_payment_promises_contract\` (\`contract_id\`),
      INDEX \`idx_payment_promises_invoice\` (\`invoice_id\`),
      INDEX \`idx_payment_promises_status\` (\`status\`),
      INDEX \`idx_payment_promises_promised_date\` (\`promised_date\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: payment_promises');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`provider_settings\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`promise_max_days\` INT UNSIGNED NOT NULL DEFAULT 5,
      \`promise_max_per_month\` INT UNSIGNED NOT NULL DEFAULT 2,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: provider_settings');

  await conn.query(`
    INSERT INTO \`${schema}\`.\`provider_settings\`
      (promise_max_days, promise_max_per_month)
    SELECT 5, 2
    WHERE NOT EXISTS (SELECT 1 FROM \`${schema}\`.\`provider_settings\`)
  `);
  console.log('  OK: provider_settings — linha padrao (5, 2)');

  console.log(`\n  v012 aplicada com sucesso em: ${schema}`);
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
      'Promessas de pagamento — tabelas payment_promises e provider_settings',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const [providers] = await conn.query(
      `
      SELECT p.slug FROM provix_core.providers p
      WHERE p.status IN ('active', 'trial')
        AND NOT EXISTS (
          SELECT 1 FROM provix_core.schema_migrations sm
          WHERE sm.slug COLLATE utf8mb4_unicode_ci = p.slug AND sm.version = ? AND sm.status = 'success'
        )
    `,
      [VERSION],
    );
    slugs = providers.map((p) => p.slug);
  } else {
    console.log('Uso: node v012_promessas_pagamento.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v012.');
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
  console.log('\nMigration v012 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
