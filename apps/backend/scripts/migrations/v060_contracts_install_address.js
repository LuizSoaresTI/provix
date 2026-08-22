/**
 * Provix — Migration v060
 * schemas provider (contracts):
 *   campos estruturados de endereco de instalacao (ponto de internet),
 *   no mesmo padrao de clients.address_*.
 *   installation_address (texto livre) NAO e removido nem alterado.
 *
 * USO:
 *   node scripts/migrations/v060_contracts_install_address.js --slug=bflink
 *   node scripts/migrations/v060_contracts_install_address.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v060';
const SCRIPT_PATH = 'scripts/migrations/v060_contracts_install_address.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

const COLUMNS = [
  {
    name: 'install_address_street',
    sql: "`install_address_street` VARCHAR(200) NULL AFTER `installation_address`",
  },
  {
    name: 'install_address_number',
    sql: "`install_address_number` VARCHAR(20) NULL AFTER `install_address_street`",
  },
  {
    name: 'install_address_complement',
    sql: "`install_address_complement` VARCHAR(100) NULL AFTER `install_address_number`",
  },
  {
    name: 'install_address_neighborhood',
    sql: "`install_address_neighborhood` VARCHAR(100) NULL AFTER `install_address_complement`",
  },
  {
    name: 'install_address_city',
    sql: "`install_address_city` VARCHAR(100) NULL AFTER `install_address_neighborhood`",
  },
  {
    name: 'install_address_state',
    sql: "`install_address_state` CHAR(2) NULL AFTER `install_address_city`",
  },
  {
    name: 'install_address_ibge_code',
    sql: "`install_address_ibge_code` VARCHAR(7) NULL AFTER `install_address_state`",
  },
  {
    name: 'install_address_zone',
    sql: "`install_address_zone` ENUM('urbana','rural') NULL AFTER `install_address_ibge_code`",
  },
  {
    name: 'install_address_zip',
    sql: "`install_address_zip` VARCHAR(9) NULL AFTER `install_address_zone`",
  },
  {
    name: 'install_address_lat',
    sql: "`install_address_lat` DECIMAL(10,7) NULL AFTER `install_address_zip`",
  },
  {
    name: 'install_address_lng',
    sql: "`install_address_lng` DECIMAL(10,7) NULL AFTER `install_address_lat`",
  },
  {
    name: 'install_address_same_as_client',
    sql: "`install_address_same_as_client` TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Se 1, usa o endereco do cliente; se 0, usa os campos install_address_* deste contrato' AFTER `install_address_lng`",
  },
];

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

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}.contracts`);

  for (const col of COLUMNS) {
    if (await columnExists(conn, schema, 'contracts', col.name)) {
      console.log(`  SKIP: ${col.name} ja existe`);
      continue;
    }
    await conn.query(
      `ALTER TABLE \`${schema}\`.\`contracts\` ADD COLUMN ${col.sql}`,
    );
    console.log(`  OK: ADD COLUMN ${col.name}`);
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log(
      'Uso: node v060_contracts_install_address.js --slug=bflink | --all',
    );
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
      'contracts.install_address_* estruturado (ponto de internet) + flag same_as_client',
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
    console.log('Nenhum provedor pendente para v060.');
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
