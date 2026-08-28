/**
 * Provix — Migration v065
 * gateway_configs.client_id / client_secret: VARCHAR(255) -> TEXT
 * Secret OAuth da Lytex ultrapassa 255 caracteres (erro ao cadastrar conta).
 *
 * NAO altera ENUM nem outras colunas. Escopo previsto: --slug=bflink
 *
 * USO:
 *   node scripts/migrations/v065_lytex_client_secret_text.js --slug=bflink
 *   node scripts/migrations/v065_lytex_client_secret_text.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v065';
const SCRIPT_PATH = 'scripts/migrations/v065_lytex_client_secret_text.js';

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
  console.log(`\nAplicando v065 em: ${schema}`);

  if (!(await tableExists(conn, schema, 'gateway_configs'))) {
    throw new Error(`Tabela gateway_configs nao existe em ${schema}`);
  }

  const [cols] = await conn.query(
    `
    SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ?
      AND TABLE_NAME = 'gateway_configs'
      AND COLUMN_NAME IN ('client_id', 'client_secret')
  `,
    [schema],
  );

  const byName = Object.fromEntries(cols.map((c) => [c.COLUMN_NAME, c]));
  if (!byName.client_id || !byName.client_secret) {
    throw new Error(`Colunas client_id/client_secret nao encontradas em ${schema}`);
  }

  const needsWiden = (col) => {
    const type = String(col.DATA_TYPE || '').toLowerCase();
    if (type === 'text' || type === 'mediumtext' || type === 'longtext') return false;
    const len = Number(col.CHARACTER_MAXIMUM_LENGTH || 0);
    return len > 0 && len < 2048;
  };

  if (!needsWiden(byName.client_id) && !needsWiden(byName.client_secret)) {
    console.log('  SKIP: client_id e client_secret ja cabem secret OAuth longo');
  } else {
    const idNull = byName.client_id.IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL';
    const secretNull = byName.client_secret.IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL';
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`gateway_configs\`
        MODIFY COLUMN \`client_id\` TEXT ${idNull},
        MODIFY COLUMN \`client_secret\` TEXT ${secretNull}
    `);
    console.log('  OK: gateway_configs.client_id + client_secret -> TEXT');
  }

  console.log(`\n  v065 aplicada com sucesso em: ${schema}`);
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
      'gateway_configs client_id/client_secret TEXT (secret OAuth Lytex > 255)',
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
    console.log('Uso: node v065_lytex_client_secret_text.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v065.');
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
  console.log('\nMigration v065 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
