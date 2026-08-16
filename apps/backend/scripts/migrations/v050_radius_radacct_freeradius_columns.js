/**
 * Provix — Migration v050
 * Completa provix_radius.radacct com colunas esperadas pelas queries padrao
 * do FreeRADIUS (mods-config/sql/main/mysql/queries.conf).
 *
 * Evidencia (srv-dev, freeradius -X):
 *   ERROR 1054 Unknown column 'connectinfo_stop' in 'SET'
 *   ERROR 1054 Unknown column 'realm' in 'INSERT INTO'
 *
 * NAO edita queries.conf — so alinha o schema da tabela.
 *
 * USO:
 *   node scripts/migrations/v050_radius_radacct_freeradius_columns.js --all
 *   node scripts/migrations/v050_radius_radacct_freeradius_columns.js --slug=bflink
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v050';
const SCRIPT_PATH = 'scripts/migrations/v050_radius_radacct_freeradius_columns.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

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

/**
 * Ordem real em srv-dev antes da v050 (DESCRIBE):
 * radacctid, provider_slug, acctsessionid, acctuniqueid, username,
 * nasipaddress, nasportid, nasporttype, acctstarttime, acctstoptime,
 * acctsessiontime, acctinputoctets, acctoutputoctets, framedipaddress,
 * acctterminatecause, calledstationid, callingstationid
 */
async function applyRadacctColumns(conn) {
  const schema = 'provix_radius';
  const table = 'radacct';
  console.log(`\nAplicando v050 em: ${schema}.${table}`);

  const columns = [
    {
      name: 'realm',
      ddl: "ADD COLUMN `realm` VARCHAR(64) NULL AFTER `username`",
    },
    {
      name: 'acctupdatetime',
      ddl: 'ADD COLUMN `acctupdatetime` DATETIME NULL AFTER `acctstarttime`',
    },
    {
      name: 'acctinterval',
      ddl: 'ADD COLUMN `acctinterval` INT NULL AFTER `acctupdatetime`',
    },
    {
      name: 'acctauthentic',
      ddl: 'ADD COLUMN `acctauthentic` VARCHAR(32) NULL AFTER `acctsessiontime`',
    },
    {
      name: 'connectinfo_start',
      ddl: 'ADD COLUMN `connectinfo_start` VARCHAR(50) NULL AFTER `acctauthentic`',
    },
    {
      name: 'connectinfo_stop',
      ddl: 'ADD COLUMN `connectinfo_stop` VARCHAR(50) NULL AFTER `connectinfo_start`',
    },
    {
      name: 'servicetype',
      ddl: 'ADD COLUMN `servicetype` VARCHAR(32) NULL AFTER `acctoutputoctets`',
    },
    {
      name: 'framedprotocol',
      ddl: 'ADD COLUMN `framedprotocol` VARCHAR(32) NULL AFTER `servicetype`',
    },
    {
      name: 'framedipv6address',
      ddl: 'ADD COLUMN `framedipv6address` VARCHAR(45) NULL AFTER `framedipaddress`',
    },
    {
      name: 'framedipv6prefix',
      ddl: 'ADD COLUMN `framedipv6prefix` VARCHAR(45) NULL AFTER `framedipv6address`',
    },
    {
      name: 'framedinterfaceid',
      ddl: 'ADD COLUMN `framedinterfaceid` VARCHAR(44) NULL AFTER `framedipv6prefix`',
    },
    {
      name: 'delegatedipv6prefix',
      ddl: 'ADD COLUMN `delegatedipv6prefix` VARCHAR(45) NULL AFTER `framedinterfaceid`',
    },
  ];

  for (const col of columns) {
    if (await columnExists(conn, schema, table, col.name)) {
      console.log(`  SKIP: ${col.name} ja existe`);
      continue;
    }
    await conn.query(`ALTER TABLE \`${schema}\`.\`${table}\` ${col.ddl}`);
    console.log(`  OK: ADD COLUMN ${col.name}`);
  }

  console.log(`\n  v050 aplicada com sucesso em: ${schema}.${table}`);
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
      'radacct: colunas padrao FreeRADIUS (realm, connectinfo_*, ipv6, etc.)',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];
  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    slugs = await getActiveSlugs(conn);
  } else {
    console.log(
      'Uso: node v050_radius_radacct_freeradius_columns.js --slug=bflink | --all',
    );
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v050.');
    await conn.end();
    return;
  }

  console.log(`Provedores (registro): ${slugs.join(', ')}`);

  try {
    await applyRadacctColumns(conn);
  } catch (err) {
    console.error(`ERRO: provix_radius.radacct — ${err.message}`);
    for (const slug of slugs) {
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
    }
    await conn.end();
    process.exit(1);
  }

  for (const slug of slugs) {
    await conn.query(
      `
      INSERT INTO provix_core.schema_migrations (slug, version, status)
      VALUES (?, ?, 'success')
      ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
    `,
      [slug, VERSION],
    );
    console.log(`OK: ${slug} (registrado)`);
  }

  await conn.end();
  console.log('\nMigration v050 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
