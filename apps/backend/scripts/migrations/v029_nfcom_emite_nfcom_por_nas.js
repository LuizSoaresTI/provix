/**
 * Provix — Migration v029
 * nas.emite_nfcom — interruptor por NAS para emissao de NFCom
 *
 * USO:
 *   node scripts/migrations/v029_nfcom_emite_nfcom_por_nas.js --slug=bflink
 *   node scripts/migrations/v029_nfcom_emite_nfcom_por_nas.js --slug=superget
 *   node scripts/migrations/v029_nfcom_emite_nfcom_por_nas.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v029';
const SCRIPT_PATH = 'scripts/migrations/v029_nfcom_emite_nfcom_por_nas.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v029 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`nas\`
      ADD COLUMN IF NOT EXISTS \`emite_nfcom\` TINYINT(1) NOT NULL DEFAULT 1
      COMMENT 'Se 0, bloqueia emissao de NFCom para contratos deste NAS'
      AFTER \`is_active\`
  `);
  console.log('  OK: nas.emite_nfcom');

  const [rows] = await conn.query(
    `SELECT id, name, emite_nfcom FROM \`${schema}\`.\`nas\` ORDER BY id`,
  );
  for (const row of rows) {
    console.log(`  NAS id=${row.id} name=${row.name} emite_nfcom=${row.emite_nfcom}`);
  }

  console.log(`\n  v029 aplicada com sucesso em: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [VERSION, 'nas.emite_nfcom — interruptor por NAS para emissao NFCom', SCRIPT_PATH],
  );

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const [providers] = await conn.query(
      `
      SELECT p.slug FROM provix_core.providers p
      WHERE p.status IN ('active', 'trial')
    `,
    );
    slugs = providers.map((p) => p.slug);
  } else {
    console.log('Uso: node v029_nfcom_emite_nfcom_por_nas.js --slug=bflink | --slug=superget | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor para v029.');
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
  console.log('\nMigration v029 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
