/**
 * Provix — Migration v010
 * Sicoob — coluna sicoob_numero_contrato_cobranca (numeroContratoCobranca)
 *
 * USO:
 *   node scripts/migrations/v010_sicoob_contrato_cobranca.js --slug=superget
 *   node scripts/migrations/v010_sicoob_contrato_cobranca.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v010';
const SCRIPT_PATH = 'scripts/migrations/v010_sicoob_contrato_cobranca.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v010 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`gateway_configs\`
      ADD COLUMN IF NOT EXISTS \`sicoob_numero_contrato_cobranca\`
        VARCHAR(20) NULL
        COMMENT 'Numero do contrato de cobranca Sicoob (numeroContratoCobranca)'
        AFTER \`sicoob_pix_key\`
  `);
  console.log('  OK: gateway_configs — sicoob_numero_contrato_cobranca');

  console.log(`\n  v010 aplicada com sucesso em: ${schema}`);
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
      'Sicoob Contrato Cobranca — coluna sicoob_numero_contrato_cobranca em gateway_configs',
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
    console.log('Uso: node v010_sicoob_contrato_cobranca.js --slug=superget | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v010.');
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
  console.log('\nMigration v010 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
