/**
 * Provix — Migration v015
 * Corrige cClass NFCom invalido (0101001) para codigo SVRS valido (0100401)
 *
 * USO:
 *   node scripts/migrations/v015_nfcom_cclass_correcao.js --slug=bflink
 *   node scripts/migrations/v015_nfcom_cclass_correcao.js --slug=superget
 *   node scripts/migrations/v015_nfcom_cclass_correcao.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v015';
const SCRIPT_PATH = 'scripts/migrations/v015_nfcom_cclass_correcao.js';
const CCLASS_CORRETO = '0100401';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v015 em: ${schema}`);

  const [grupos] = await conn.query(
    `UPDATE \`${schema}\`.\`nfcom_grupos_fiscais\`
     SET \`cclass\` = ?
     WHERE \`cclass\` IN ('0101001', '0400401') OR \`cclass\` IS NULL OR \`cclass\` = ''`,
    [CCLASS_CORRETO],
  );
  console.log(`  OK: nfcom_grupos_fiscais (${grupos.affectedRows || 0} linha(s))`);

  const [settings] = await conn.query(
    `UPDATE \`${schema}\`.\`provider_settings\`
     SET \`nfcom_cclass\` = ?
     WHERE \`nfcom_cclass\` IN ('0101001', '0400401') OR \`nfcom_cclass\` IS NULL OR \`nfcom_cclass\` = ''`,
    [CCLASS_CORRETO],
  );
  console.log(`  OK: provider_settings (${settings.affectedRows || 0} linha(s))`);

  console.log(`\n  v015 aplicada com sucesso em: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [VERSION, 'Corrige cClass NFCom para 0100401 (Assinatura SCM)', SCRIPT_PATH],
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
    console.log('Uso: node v015_nfcom_cclass_correcao.js --slug=bflink | --slug=superget | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v015.');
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
  console.log('\nMigration v015 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
