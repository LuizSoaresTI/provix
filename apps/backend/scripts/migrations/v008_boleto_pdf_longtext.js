/**
 * Provix — Migration v008
 * invoices.boleto_pdf — LONGTEXT para suportar PDF Base64 (Sicoob)
 *
 * USO:
 *   node scripts/migrations/v008_boleto_pdf_longtext.js --slug=bflink
 *   node scripts/migrations/v008_boleto_pdf_longtext.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v008';
const SCRIPT_PATH = 'scripts/migrations/v008_boleto_pdf_longtext.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v008 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`invoices\`
      MODIFY COLUMN \`boleto_pdf\` LONGTEXT NULL
      COMMENT 'URL ou data URI Base64 do PDF do boleto'
  `);
  console.log('  OK: invoices — boleto_pdf LONGTEXT');

  console.log(`\n  v008 aplicada com sucesso em: ${schema}`);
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
      'boleto_pdf LONGTEXT — suporte a PDF Base64 Sicoob',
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
    console.log('Uso: node v008_boleto_pdf_longtext.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v008.');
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
  console.log('\nMigration v008 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
