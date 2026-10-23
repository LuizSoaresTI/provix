/**
 * Provix — Migration v006
 * Suporte ao gateway Sicoob — ENUMs e colunas especificas em gateway_configs
 *
 * USO:
 *   node scripts/migrations/v006_sicoob_gateway.js --slug=bflink
 *   node scripts/migrations/v006_sicoob_gateway.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v006';
const SCRIPT_PATH = 'scripts/migrations/v006b_sicoob_gateway.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v006 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`gateway_configs\`
      ADD COLUMN IF NOT EXISTS \`sicoob_cert_path\`
        VARCHAR(500) NULL
        COMMENT 'Caminho absoluto do certificado .p12 do Sicoob'
        AFTER \`pix_cert_path\`,
      ADD COLUMN IF NOT EXISTS \`sicoob_cert_password\`
        VARCHAR(500) NULL
        COMMENT 'Senha do certificado .p12 do Sicoob'
        AFTER \`sicoob_cert_path\`,
      ADD COLUMN IF NOT EXISTS \`sicoob_numero_cooperativa\`
        VARCHAR(20) NULL
        COMMENT 'Numero da cooperativa Sicoob'
        AFTER \`sicoob_cert_password\`,
      ADD COLUMN IF NOT EXISTS \`sicoob_numero_conta\`
        VARCHAR(20) NULL
        COMMENT 'Numero da conta corrente no Sicoob'
        AFTER \`sicoob_numero_cooperativa\`,
      ADD COLUMN IF NOT EXISTS \`sicoob_pix_key\`
        VARCHAR(255) NULL
        COMMENT 'Chave PIX cadastrada no Sicoob'
        AFTER \`sicoob_numero_conta\`
  `);
  console.log('  OK: gateway_configs — colunas sicoob_*');

  // Inclui internal e lytex. Uma reexecucao desta v006 nao pode
  // estreitar o ENUM depois que v037/v064/v066 ja ampliaram.
  await conn.query(`
    ALTER TABLE \`${schema}\`.\`gateway_configs\`
      MODIFY COLUMN \`gateway\`
        ENUM('efi','asaas','sicoob','internal','lytex') NOT NULL
        COLLATE utf8mb4_unicode_ci
  `);
  console.log('  OK: gateway_configs — ENUM gateway + sicoob, internal, lytex');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`contracts\`
      MODIFY COLUMN \`gateway\`
        ENUM('efi','asaas','internal','sicoob','lytex') NULL
        COMMENT 'Gateway de pagamento do contrato'
  `);
  console.log('  OK: contracts — ENUM gateway + sicoob, lytex');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`invoices\`
      MODIFY COLUMN \`gateway\`
        ENUM('efi','asaas','internal','sicoob','lytex') NULL
  `);
  console.log('  OK: invoices — ENUM gateway + sicoob, lytex');

  console.log(`\n  v006 aplicada com sucesso em: ${schema}`);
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
      'Gateway Sicoob — ENUMs e colunas sicoob_* em gateway_configs, contracts e invoices',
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
    console.log('Uso: node v006_sicoob_gateway.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v006.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  let failed = false;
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
      failed = true;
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
  if (failed) process.exit(1);
  console.log('\nMigration v006 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
