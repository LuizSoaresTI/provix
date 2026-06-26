/**
 * Provix — Migration v030
 * Migra interruptor NFCom de nas.emite_nfcom (v029) para pops.emite_nfcom
 *
 * USO:
 *   node scripts/migrations/v030_nfcom_emite_nfcom_por_pop.js --slug=bflink
 *   node scripts/migrations/v030_nfcom_emite_nfcom_por_pop.js --slug=superget
 *   node scripts/migrations/v030_nfcom_emite_nfcom_por_pop.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v030';
const SCRIPT_PATH = 'scripts/migrations/v030_nfcom_emite_nfcom_por_pop.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v030 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`pops\`
      ADD COLUMN IF NOT EXISTS \`emite_nfcom\` TINYINT(1) NOT NULL DEFAULT 1
      COMMENT 'Se 0, bloqueia emissao de NFCom para contratos deste POP'
      AFTER \`is_active\`
  `);
  console.log('  OK: pops.emite_nfcom');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`nas\`
      DROP COLUMN IF EXISTS \`emite_nfcom\`
  `);
  console.log('  OK: nas.emite_nfcom removido');

  const [pops] = await conn.query(
    `SELECT id, name, city, emite_nfcom FROM \`${schema}\`.\`pops\` ORDER BY id`,
  );
  for (const row of pops) {
    console.log(`  POP id=${row.id} name=${row.name} city=${row.city || '-'} emite_nfcom=${row.emite_nfcom}`);
  }

  console.log(`\n  v030 aplicada com sucesso em: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [VERSION, 'pops.emite_nfcom — migra interruptor NFCom de NAS para POP', SCRIPT_PATH],
  );

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const [providers] = await conn.query(
      `SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')`,
    );
    slugs = providers.map((p) => p.slug);
  } else {
    console.log('Uso: node v030_nfcom_emite_nfcom_por_pop.js --slug=bflink | --slug=superget | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor para v030.');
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
  console.log('\nMigration v030 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
