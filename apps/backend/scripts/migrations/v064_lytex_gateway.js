/**
 * Provix — Migration v064
 * Gateway Lytex — ENUM em gateway_configs + tabela gateway_webhook_logs
 *
 * NAO altera contracts.gateway nem invoices.gateway (fica para Parte 4).
 *
 * USO:
 *   node scripts/migrations/v064_lytex_gateway.js --slug=bflink
 *   node scripts/migrations/v064_lytex_gateway.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v064';
const SCRIPT_PATH = 'scripts/migrations/v064_lytex_gateway.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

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
  console.log(`\nAplicando v064 em: ${schema}`);

  if (!(await tableExists(conn, schema, 'gateway_configs'))) {
    throw new Error(`Tabela gateway_configs nao existe em ${schema}`);
  }

  const [cols] = await conn.query(
    `
    SELECT COLUMN_TYPE, COLLATION_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'gateway_configs' AND COLUMN_NAME = 'gateway'
    LIMIT 1
  `,
    [schema],
  );
  if (!cols.length) {
    throw new Error(`Coluna gateway_configs.gateway nao existe em ${schema}`);
  }

  const columnType = String(cols[0].COLUMN_TYPE || '');
  const collation = cols[0].COLLATION_NAME;
  const needsLytex = !columnType.includes("'lytex'");
  const needsCollation = collation !== 'utf8mb4_unicode_ci';

  if (!needsLytex && !needsCollation) {
    console.log('  SKIP: gateway_configs.gateway ja inclui lytex e collation correta');
  } else {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`gateway_configs\`
        MODIFY COLUMN \`gateway\`
          ENUM('efi','asaas','sicoob','internal','lytex') NOT NULL
          COLLATE utf8mb4_unicode_ci
    `);
    console.log('  OK: gateway_configs — ENUM gateway + lytex');
  }

  if (await tableExists(conn, schema, 'gateway_webhook_logs')) {
    console.log('  SKIP: gateway_webhook_logs ja existe');
  } else {
    await conn.query(`
      CREATE TABLE \`${schema}\`.\`gateway_webhook_logs\` (
        \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`gateway\` VARCHAR(20) NOT NULL,
        \`account_id\` INT UNSIGNED NULL,
        \`raw_payload\` LONGTEXT NOT NULL,
        \`headers\` LONGTEXT NULL,
        \`processed\` TINYINT(1) NOT NULL DEFAULT 0,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_gwl_gateway_created\` (\`gateway\`, \`created_at\`),
        KEY \`idx_gwl_processed\` (\`processed\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('  OK: CREATE TABLE gateway_webhook_logs');
  }

  console.log(`\n  v064 aplicada com sucesso em: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await ensureControlTables(conn);

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [
      VERSION,
      'Gateway Lytex — ENUM gateway_configs + tabela gateway_webhook_logs (Parte 2)',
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
    console.log('Uso: node v064_lytex_gateway.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v064.');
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
  console.log('\nMigration v064 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
