/**
 * Provix — Migration v049
 * UNIQUE KEY em provix_radius.radcheck / radreply (username, attribute)
 * para impedir duplicatas no upsert de credenciais RADIUS.
 *
 * Schema compartilhado — nao altera tabelas por provedor.
 * Limpa duplicatas existentes (mantem id mais alto) antes do ALTER.
 *
 * USO:
 *   node scripts/migrations/v049_radius_unique_username_attribute.js --all
 *   node scripts/migrations/v049_radius_unique_username_attribute.js --slug=bflink
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v049';
const SCRIPT_PATH = 'scripts/migrations/v049_radius_unique_username_attribute.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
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

async function applyRadiusUniqueKeys(conn) {
  const schema = 'provix_radius';
  console.log(`\nAplicando v049 em: ${schema}`);

  // Antes do UNIQUE KEY: remove duplicatas (mantem a linha com id mais alto).
  // Motivo: ADD UNIQUE KEY falha se ja existirem (username, attribute) repetidos
  // gerados pelo upsert antigo sem constraint.
  const [dupCheck] = await conn.query(`
    SELECT username, attribute, COUNT(*) AS c
    FROM \`${schema}\`.\`radcheck\`
    GROUP BY username, attribute
    HAVING c > 1
  `);
  const [dupReply] = await conn.query(`
    SELECT username, attribute, COUNT(*) AS c
    FROM \`${schema}\`.\`radreply\`
    GROUP BY username, attribute
    HAVING c > 1
  `);

  console.log(
    `  Duplicatas radcheck antes da limpeza: ${dupCheck.length}`,
  );
  console.log(
    `  Duplicatas radreply antes da limpeza: ${dupReply.length}`,
  );

  if (dupCheck.length) {
    console.log('  Limpando duplicatas em radcheck (mantem MAX(id))...');
    await conn.query(`
      DELETE t1 FROM \`${schema}\`.\`radcheck\` t1
      INNER JOIN \`${schema}\`.\`radcheck\` t2
        ON t1.username = t2.username
       AND t1.attribute = t2.attribute
       AND t1.id < t2.id
    `);
  } else {
    console.log('  SKIP limpeza radcheck: nenhuma duplicata');
  }

  if (dupReply.length) {
    console.log('  Limpando duplicatas em radreply (mantem MAX(id))...');
    await conn.query(`
      DELETE t1 FROM \`${schema}\`.\`radreply\` t1
      INNER JOIN \`${schema}\`.\`radreply\` t2
        ON t1.username = t2.username
       AND t1.attribute = t2.attribute
       AND t1.id < t2.id
    `);
  } else {
    console.log('  SKIP limpeza radreply: nenhuma duplicata');
  }

  if (!(await indexExists(conn, schema, 'radcheck', 'uq_username_attribute'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`radcheck\`
        ADD UNIQUE KEY \`uq_username_attribute\` (\`username\`, \`attribute\`)
    `);
    console.log('  OK: radcheck.uq_username_attribute');
  } else {
    console.log('  SKIP: radcheck.uq_username_attribute ja existe');
  }

  if (!(await indexExists(conn, schema, 'radreply', 'uq_username_attribute'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`radreply\`
        ADD UNIQUE KEY \`uq_username_attribute\` (\`username\`, \`attribute\`)
    `);
    console.log('  OK: radreply.uq_username_attribute');
  } else {
    console.log('  SKIP: radreply.uq_username_attribute ja existe');
  }

  console.log(`\n  v049 aplicada com sucesso em: ${schema}`);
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
      'UNIQUE KEY (username, attribute) em provix_radius.radcheck e radreply',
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
      'Uso: node v049_radius_unique_username_attribute.js --slug=bflink | --all',
    );
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v049.');
    await conn.end();
    return;
  }

  console.log(`Provedores (registro): ${slugs.join(', ')}`);

  try {
    await applyRadiusUniqueKeys(conn);
  } catch (err) {
    console.error(`ERRO: provix_radius — ${err.message}`);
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
  console.log('\nMigration v049 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
