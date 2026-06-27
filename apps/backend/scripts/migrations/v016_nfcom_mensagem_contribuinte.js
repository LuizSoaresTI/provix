/**
 * Provix — Migration v016
 * NFCom — area do contribuinte no DANFE-COM
 *
 * USO:
 *   node scripts/migrations/v016_nfcom_mensagem_contribuinte.js --slug=bflink
 *   node scripts/migrations/v016_nfcom_mensagem_contribuinte.js --slug=superget
 *   node scripts/migrations/v016_nfcom_mensagem_contribuinte.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v016';
const SCRIPT_PATH = 'scripts/migrations/v016_nfcom_mensagem_contribuinte.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v016 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`provider_settings\`
      ADD COLUMN IF NOT EXISTS \`nfcom_mensagem_contribuinte\` TEXT NULL
      COMMENT 'Texto da area do contribuinte no DANFE-COM (avisos de cobranca, etc)'
      AFTER \`nfcom_cert_senha\`
  `);
  console.log('  OK: provider_settings.nfcom_mensagem_contribuinte');

  console.log(`\n  v016 aplicada com sucesso em: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [VERSION, 'NFCom — mensagem area do contribuinte no DANFE', SCRIPT_PATH],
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
    console.log('Uso: node v016_nfcom_mensagem_contribuinte.js --slug=bflink | --slug=superget | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v016.');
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
  console.log('\nMigration v016 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
