/**
 * Provix — Migration v021
 * Anatel DICI Acessos Mensal — colunas em clients e contracts
 *
 * USO:
 *   node scripts/migrations/v021_anatel_dici_banco_dados.js --slug=bflink
 *   node scripts/migrations/v021_anatel_dici_banco_dados.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v021';
const SCRIPT_PATH = 'scripts/migrations/v021_anatel_dici_banco_dados.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v021 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`clients\`
      ADD COLUMN IF NOT EXISTS \`person_type\`
        ENUM('pf','pj','uso_proprio') NULL
        COMMENT 'Tipo de pessoa para DICI Anatel — NULL = ainda nao classificado'
        AFTER \`cpf_cnpj\`,
      ADD COLUMN IF NOT EXISTS \`address_ibge_code\`
        VARCHAR(7) NULL
        COMMENT 'Codigo IBGE do municipio do endereco do cliente'
        AFTER \`address_state\`,
      ADD COLUMN IF NOT EXISTS \`address_zone\`
        ENUM('urbana','rural') NULL
        COMMENT 'Zona do endereco para DICI Anatel — NULL = ainda nao classificado'
        AFTER \`address_ibge_code\`
  `);
  console.log('  OK: clients — person_type, address_ibge_code, address_zone');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`contracts\`
      ADD COLUMN IF NOT EXISTS \`access_medium\`
        VARCHAR(40) NULL
        COMMENT 'Meio de transmissao DICI Anatel — valores a confirmar no manual oficial'
        AFTER \`device_access_port\`,
      ADD COLUMN IF NOT EXISTS \`access_technology\`
        VARCHAR(40) NULL
        COMMENT 'Tecnologia de acesso DICI Anatel — valores a confirmar no manual oficial'
        AFTER \`access_medium\`
  `);
  console.log('  OK: contracts — access_medium, access_technology');

  console.log(`\n  v021 aplicada com sucesso em: ${schema}`);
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
      'Anatel DICI — person_type, address_ibge_code, address_zone em clients; access_medium e access_technology em contracts',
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
    console.log('Uso: node v021_anatel_dici_banco_dados.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v021.');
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
  console.log('\nMigration v021 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
