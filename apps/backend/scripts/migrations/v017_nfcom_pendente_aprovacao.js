/**
 * Provix — Migration v017
 * NFCom — status pendente_aprovacao para fluxo de pre-aprovacao
 *
 * USO:
 *   node scripts/migrations/v017_nfcom_pendente_aprovacao.js --slug=bflink
 *   node scripts/migrations/v017_nfcom_pendente_aprovacao.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v017';
const SCRIPT_PATH = 'scripts/migrations/v017_nfcom_pendente_aprovacao.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v017 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`nfcoms\`
      MODIFY COLUMN \`status\` ENUM(
        'pendente',
        'pendente_aprovacao',
        'autorizada',
        'rejeitada',
        'cancelada',
        'substituida'
      ) NOT NULL DEFAULT 'pendente'
  `);
  console.log('  OK: nfcoms.status — pendente_aprovacao adicionado ao enum');

  console.log(`\n  v017 aplicada com sucesso em: ${schema}`);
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
      'NFCom — status pendente_aprovacao para fluxo de pre-aprovacao',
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
    console.log('Uso: node v017_nfcom_pendente_aprovacao.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v017.');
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
  console.log('\nMigration v017 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
