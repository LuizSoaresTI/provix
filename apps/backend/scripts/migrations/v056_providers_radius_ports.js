/**
 * Provix — Migration v056
 * provix_core.providers: portas RADIUS dedicadas (container FreeRADIUS por provedor)
 *
 * USO:
 *   node scripts/migrations/v056_providers_radius_ports.js --all
 *   node scripts/migrations/v056_providers_radius_ports.js --slug=bflink
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v056';
const SCRIPT_PATH = 'scripts/migrations/v056_providers_radius_ports.js';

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

async function applyCore(conn) {
  console.log('\nAplicando v056 em: provix_core.providers');

  if (!(await columnExists(conn, 'provix_core', 'providers', 'radius_auth_port'))) {
    await conn.query(`
      ALTER TABLE \`provix_core\`.\`providers\`
        ADD COLUMN \`radius_auth_port\` INT NULL
          COMMENT 'Porta de autenticacao RADIUS dedicada deste provedor (container proprio)'
    `);
    console.log('  OK: ADD COLUMN radius_auth_port');
  } else {
    console.log('  SKIP: radius_auth_port ja existe');
  }

  if (!(await columnExists(conn, 'provix_core', 'providers', 'radius_acct_port'))) {
    await conn.query(`
      ALTER TABLE \`provix_core\`.\`providers\`
        ADD COLUMN \`radius_acct_port\` INT NULL
          COMMENT 'Porta de accounting RADIUS dedicada'
          AFTER \`radius_auth_port\`
    `);
    console.log('  OK: ADD COLUMN radius_acct_port');
  } else {
    console.log('  SKIP: radius_acct_port ja existe');
  }

  if (!(await columnExists(conn, 'provix_core', 'providers', 'radius_coa_port'))) {
    await conn.query(`
      ALTER TABLE \`provix_core\`.\`providers\`
        ADD COLUMN \`radius_coa_port\` INT NULL
          COMMENT 'Porta de CoA/Disconnect RADIUS dedicada'
          AFTER \`radius_acct_port\`
    `);
    console.log('  OK: ADD COLUMN radius_coa_port');
  } else {
    console.log('  SKIP: radius_coa_port ja existe');
  }

  // Seed bflink com o bloco ja em uso pelo container existente (evita colisao no proximo allocate)
  const [upd] = await conn.query(`
    UPDATE \`provix_core\`.\`providers\`
    SET
      radius_auth_port = 1812,
      radius_acct_port = 1813,
      radius_coa_port = 3799
    WHERE slug = 'bflink'
      AND (radius_auth_port IS NULL OR radius_auth_port = 0)
  `);
  console.log(`  OK: seed bflink ports 1812/1813/3799 (affected=${upd.affectedRows ?? upd})`);
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v056_providers_radius_ports.js --slug=bflink | --all');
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
      'providers.radius_auth_port / radius_acct_port / radius_coa_port (FreeRADIUS multi-container)',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];
  if (targetSlug) {
    slugs = [targetSlug];
  } else {
    slugs = await getActiveSlugs(conn);
  }

  console.log(`Provedores (registro): ${slugs.join(', ') || '(nenhum)'}`);

  try {
    await applyCore(conn);
  } catch (err) {
    console.error(`ERRO: ${err.message}`);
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
  console.log(`\nMigration ${VERSION} concluida!`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
