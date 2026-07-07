/**
 * Provix — Migration v041
 * OLT multi-vendor — coluna vendor em olts + tabela olt_parks_port_profiles
 *
 * USO:
 *   node scripts/migrations/v041_olt_multi_vendor_parks.js --slug=bflink
 *   node scripts/migrations/v041_olt_multi_vendor_parks.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v041';
const SCRIPT_PATH = 'scripts/migrations/v041_olt_multi_vendor_parks.js';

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

async function fkExists(conn, schema, table, constraintName) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?
      AND CONSTRAINT_TYPE = 'FOREIGN KEY'
    LIMIT 1
  `,
    [schema, table, constraintName],
  );
  return rows.length > 0;
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v041 em: ${schema}`);

  const [oltTables] = await conn.query(
    `
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'olts'
    LIMIT 1
  `,
    [schema],
  );
  if (!oltTables.length) {
    throw new Error('Tabela olts nao encontrada — aplique v002_modulo_olt.js antes desta migration');
  }

  if (!(await columnExists(conn, schema, 'olts', 'vendor'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`olts\`
        ADD COLUMN \`vendor\` ENUM('huawei','parks') NOT NULL DEFAULT 'huawei' AFTER \`model\`
    `);
    console.log('  OK: olts.vendor');
  } else {
    console.log('  OK: olts.vendor (ja existe)');
  }

  if (!(await tableExists(conn, schema, 'olt_parks_port_profiles'))) {
    await conn.query(`
      CREATE TABLE \`${schema}\`.\`olt_parks_port_profiles\` (
        \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`olt_id\` INT UNSIGNED NOT NULL,
        \`gpon_port\` TINYINT UNSIGNED NOT NULL COMMENT 'Numero da porta GPON (ex: 1 para gpon1/1)',
        \`mode\` ENUM('bridge','router') NOT NULL,
        \`vlan\` SMALLINT UNSIGNED NOT NULL,
        \`flow_profile\` VARCHAR(100) NOT NULL COMMENT 'Nome do perfil de flow ja criado na OLT',
        \`vlan_translation_profile\` VARCHAR(100) DEFAULT NULL COMMENT 'Apenas para modo bridge',
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_olt_id\` (\`olt_id\`),
        CONSTRAINT \`fk_parks_port_profiles_olt\` FOREIGN KEY (\`olt_id\`) REFERENCES \`olts\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
    `);
    console.log('  OK: olt_parks_port_profiles');
  } else {
    console.log('  OK: olt_parks_port_profiles (ja existe)');
    if (!(await fkExists(conn, schema, 'olt_parks_port_profiles', 'fk_parks_port_profiles_olt'))) {
      await conn.query(`
        ALTER TABLE \`${schema}\`.\`olt_parks_port_profiles\`
          ADD CONSTRAINT \`fk_parks_port_profiles_olt\`
          FOREIGN KEY (\`olt_id\`) REFERENCES \`olts\`(\`id\`) ON DELETE CASCADE
      `);
      console.log('  OK: olt_parks_port_profiles — FK fk_parks_port_profiles_olt');
    }
  }

  console.log(`\n  v041 aplicada com sucesso em: ${schema}`);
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
      'OLT multi-vendor — vendor em olts + olt_parks_port_profiles (Parks)',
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
    console.log('Uso: node v041_olt_multi_vendor_parks.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v041.');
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
  console.log('\nMigration v041 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
