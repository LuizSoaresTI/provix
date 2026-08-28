/**
 * Provix — Migration v066
 * Inclui 'lytex' no ENUM de contracts.gateway e invoices.gateway
 * para permitir vincular conta portadora Lytex ao contrato.
 *
 * NAO liga generateCharge / resolvePaymentAccount (continua Parte 4).
 *
 * USO:
 *   node scripts/migrations/v066_lytex_contract_gateway_enum.js --slug=bflink
 *   node scripts/migrations/v066_lytex_contract_gateway_enum.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v066';
const SCRIPT_PATH = 'scripts/migrations/v066_lytex_contract_gateway_enum.js';
const TARGET_ENUM = "ENUM('efi','asaas','internal','sicoob','lytex')";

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

async function modifyGatewayEnum(conn, schema, table) {
  const [cols] = await conn.query(
    `
    SELECT COLUMN_TYPE, IS_NULLABLE, COLLATION_NAME
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = 'gateway'
    LIMIT 1
  `,
    [schema, table],
  );
  if (!cols.length) {
    throw new Error(`Coluna ${table}.gateway nao existe em ${schema}`);
  }

  const columnType = String(cols[0].COLUMN_TYPE || '');
  if (columnType.includes("'lytex'")) {
    console.log(`  SKIP: ${table}.gateway ja inclui lytex`);
    return;
  }

  const nullable = cols[0].IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL';
  const collation = cols[0].COLLATION_NAME
    ? ` COLLATE ${cols[0].COLLATION_NAME}`
    : '';
  await conn.query(`
    ALTER TABLE \`${schema}\`.\`${table}\`
      MODIFY COLUMN \`gateway\` ${TARGET_ENUM} ${nullable}${collation}
  `);
  console.log(`  OK: ${table}.gateway + lytex`);
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v066 em: ${schema}`);

  if (!(await tableExists(conn, schema, 'contracts'))) {
    throw new Error(`Tabela contracts nao existe em ${schema}`);
  }
  if (!(await tableExists(conn, schema, 'invoices'))) {
    throw new Error(`Tabela invoices nao existe em ${schema}`);
  }

  await modifyGatewayEnum(conn, schema, 'contracts');
  await modifyGatewayEnum(conn, schema, 'invoices');

  console.log(`\n  v066 aplicada com sucesso em: ${schema}`);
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
      'ENUM contracts.gateway e invoices.gateway incluem lytex (vinculo de conta)',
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
    console.log('Uso: node v066_lytex_contract_gateway_enum.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v066.');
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
  console.log('\nMigration v066 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
