/**
 * Provix — Migration v024
 * Termo de Comodato (fase 1/3) — model em stock_products,
 * replacement_value em contract_stock_items, tabela comodato_templates
 *
 * USO:
 *   node scripts/migrations/v024_termo_comodato_schema.js --slug=bflink
 *   node scripts/migrations/v024_termo_comodato_schema.js --slug=superget
 *   node scripts/migrations/v024_termo_comodato_schema.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v024';
const SCRIPT_PATH = 'scripts/migrations/v024_termo_comodato_schema.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v024 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`stock_products\`
      ADD COLUMN IF NOT EXISTS \`model\` VARCHAR(100) NULL
        COMMENT 'Modelo do produto (ex: HG8245H)'
      AFTER \`manufacturer\`
  `);
  console.log('  OK: stock_products.model');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`contract_stock_items\`
      ADD COLUMN IF NOT EXISTS \`replacement_value\` DECIMAL(10,2) NULL
        COMMENT 'Snapshot do unit_price do produto na instalacao'
      AFTER \`install_longitude\`
  `);
  console.log('  OK: contract_stock_items.replacement_value');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`comodato_templates\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_type\` ENUM('residencial','residencial_comodato','empresarial') NOT NULL,
      \`template_content\` LONGTEXT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_comodato_templates_contract_type\` (\`contract_type\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: comodato_templates');

  await conn.query(`
    INSERT IGNORE INTO \`${schema}\`.\`comodato_templates\` (\`contract_type\`)
    VALUES ('residencial'), ('residencial_comodato'), ('empresarial')
  `);
  console.log('  OK: comodato_templates seed (3 tipos)');

  const [rows] = await conn.query(
    `SELECT contract_type, template_content IS NOT NULL AS has_content
     FROM \`${schema}\`.\`comodato_templates\`
     ORDER BY contract_type`,
  );
  console.log(`  Verificacao: ${rows.length} linha(s) em comodato_templates`);
  for (const row of rows) {
    console.log(`    - ${row.contract_type} (conteudo: ${row.has_content ? 'sim' : 'null'})`);
  }

  console.log(`\n  v024 aplicada com sucesso em: ${schema}`);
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
      'Termo de Comodato fase 1 — model, replacement_value, comodato_templates',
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
    console.log(
      'Uso: node v024_termo_comodato_schema.js --slug=bflink | --slug=superget | --all',
    );
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v024.');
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
  console.log('\nMigration v024 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
