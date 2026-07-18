/**
 * Provix — Migration v043
 * OLT ZTE support — vendor 'zte' em olts + onu_type em contract_onus e authorized_onus
 *
 * USO:
 *   node scripts/migrations/v043_olt_zte_support.js --slug=bflink
 *   node scripts/migrations/v043_olt_zte_support.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v043';
const SCRIPT_PATH = 'scripts/migrations/v043_olt_zte_support.js';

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
  console.log(`\nAplicando v043 em: ${schema}`);

  if (!(await tableExists(conn, schema, 'olts'))) {
    throw new Error('Tabela olts nao encontrada — aplique v002_modulo_olt.js antes desta migration');
  }

  // 1. Coluna vendor em olts: garantir ENUM('huawei','parks','zte')
  if (!(await columnExists(conn, schema, 'olts', 'vendor'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`olts\`
        ADD COLUMN \`vendor\` ENUM('huawei','parks','zte') NOT NULL DEFAULT 'huawei' AFTER \`model\`
    `);
    console.log("  OK: olts.vendor (ADD COLUMN — schema sem v041)");
  } else {
    const vendorType = (await getColumnType(conn, schema, 'olts', 'vendor')) || '';
    if (!vendorType.toLowerCase().includes("'zte'")) {
      await conn.query(`
        ALTER TABLE \`${schema}\`.\`olts\`
          MODIFY \`vendor\` ENUM('huawei','parks','zte') NOT NULL DEFAULT 'huawei'
      `);
      console.log("  OK: olts.vendor (MODIFY — 'zte' adicionado ao ENUM)");
    } else {
      console.log("  SKIP: olts.vendor ja inclui 'zte'");
    }
  }

  // 2. Coluna onu_type em contract_onus
  if (!(await tableExists(conn, schema, 'contract_onus'))) {
    throw new Error('Tabela contract_onus nao encontrada — aplique v002_modulo_olt.js antes desta migration');
  }
  if (!(await columnExists(conn, schema, 'contract_onus', 'onu_type'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`contract_onus\`
        ADD COLUMN \`onu_type\` VARCHAR(50) NULL AFTER \`serial_number\`
    `);
    console.log('  OK: contract_onus.onu_type');
  } else {
    console.log('  SKIP: contract_onus.onu_type ja existe');
  }

  // 3. Coluna onu_type em authorized_onus
  if (!(await tableExists(conn, schema, 'authorized_onus'))) {
    throw new Error('Tabela authorized_onus nao encontrada — aplique v002_modulo_olt.js antes desta migration');
  }
  if (!(await columnExists(conn, schema, 'authorized_onus', 'onu_type'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`authorized_onus\`
        ADD COLUMN \`onu_type\` VARCHAR(50) NULL AFTER \`sn_onu\`
    `);
    console.log('  OK: authorized_onus.onu_type');
  } else {
    console.log('  SKIP: authorized_onus.onu_type ja existe');
  }

  console.log(`\n  v043 aplicada com sucesso em: ${schema}`);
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
      "OLT ZTE support — vendor 'zte' em olts + onu_type em contract_onus/authorized_onus",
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
    console.log('Uso: node v043_olt_zte_support.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v043.');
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
  console.log('\nMigration v043 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
