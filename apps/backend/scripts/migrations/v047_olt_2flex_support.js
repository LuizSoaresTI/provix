/**
 * Provix — Migration v047
 * OLT 2Flex support — vendor '2flex' em olts (apenas extensao do ENUM)
 *
 * USO:
 *   node scripts/migrations/v047_olt_2flex_support.js --slug=bflink
 *   node scripts/migrations/v047_olt_2flex_support.js --all
 *
 * Escopo: SOMENTE ENUM olts.vendor. Sem colunas/tabelas novas.
 * Logica de provisionamento/autofind/remove fica para prompt futuro.
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v047';
const SCRIPT_PATH = 'scripts/migrations/v047_olt_2flex_support.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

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

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v047 em: ${schema}`);

  if (!(await tableExists(conn, schema, 'olts'))) {
    throw new Error('Tabela olts nao encontrada — aplique v002_modulo_olt.js antes desta migration');
  }

  // Coluna vendor em olts: garantir ENUM('huawei','parks','zte','2flex')
  if (!(await columnExists(conn, schema, 'olts', 'vendor'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`olts\`
        ADD COLUMN \`vendor\` ENUM('huawei','parks','zte','2flex') NOT NULL DEFAULT 'huawei' AFTER \`model\`
    `);
    console.log("  OK: olts.vendor (ADD COLUMN — schema sem v041/v043)");
  } else {
    const vendorType = (await getColumnType(conn, schema, 'olts', 'vendor')) || '';
    if (!vendorType.toLowerCase().includes("'2flex'")) {
      await conn.query(`
        ALTER TABLE \`${schema}\`.\`olts\`
          MODIFY \`vendor\` ENUM('huawei','parks','zte','2flex') NOT NULL DEFAULT 'huawei'
      `);
      console.log("  OK: olts.vendor (MODIFY — '2flex' adicionado ao ENUM)");
    } else {
      console.log("  SKIP: olts.vendor ja inclui '2flex'");
    }
  }

  console.log(`\n  v047 aplicada com sucesso em: ${schema}`);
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
      "OLT 2Flex support — vendor '2flex' em olts (ENUM only)",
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
    console.log('Uso: node v047_olt_2flex_support.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v047.');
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
  console.log('\nMigration v047 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
