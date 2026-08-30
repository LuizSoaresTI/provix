/**
 * Provix — Migration v068
 * schemas provider (contracts):
 *   unified_billing_parent_id INT UNSIGNED NULL
 *   Filhos apontam para o contrato principal (mais antigo do grupo).
 *   Principal permanece NULL. Filhos nao geram boleto proprio.
 *
 * USO:
 *   node scripts/migrations/v068_cobranca_unificada.js --slug=bflink
 *   node scripts/migrations/v068_cobranca_unificada.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v068';
const SCRIPT_PATH = 'scripts/migrations/v068_cobranca_unificada.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

const COLUMN_SQL =
  "`unified_billing_parent_id` INT UNSIGNED NULL COMMENT 'Se preenchido, este ponto nao gera boleto; o valor entra na cobranca do contrato principal (mais antigo do grupo)' AFTER `skip_auto_billing`";

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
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

async function indexExists(conn, schema, table, indexName) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?
    LIMIT 1
  `,
    [schema, table, indexName],
  );
  return rows.length > 0;
}

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}.contracts`);

  if (await columnExists(conn, schema, 'contracts', 'unified_billing_parent_id')) {
    console.log('  SKIP: unified_billing_parent_id ja existe');
  } else {
    await conn.query(
      `ALTER TABLE \`${schema}\`.\`contracts\` ADD COLUMN ${COLUMN_SQL}`,
    );
    console.log('  OK: ADD COLUMN unified_billing_parent_id');
  }

  if (await indexExists(conn, schema, 'contracts', 'idx_contracts_unified_parent')) {
    console.log('  SKIP: idx_contracts_unified_parent ja existe');
  } else {
    await conn.query(
      `ALTER TABLE \`${schema}\`.\`contracts\` ADD INDEX \`idx_contracts_unified_parent\` (\`unified_billing_parent_id\`)`,
    );
    console.log('  OK: INDEX idx_contracts_unified_parent');
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v068_cobranca_unificada.js --slug=bflink | --all');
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
    [
      VERSION,
      'contracts.unified_billing_parent_id — cobranca unificada entre pontos do mesmo cliente',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];
  if (targetSlug) {
    slugs = [targetSlug];
  } else {
    slugs = await getActiveSlugs(conn);
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v068.');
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
  console.log('\nMigration v068 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
