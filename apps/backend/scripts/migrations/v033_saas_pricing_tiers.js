/**
 * Provix — Migration v033
 * Tabela saas_pricing_tiers (provix_core) — faixas de preco por quantidade de clientes ativos
 *
 * USO:
 *   node scripts/migrations/v033_saas_pricing_tiers.js
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v033';
const SCRIPT_PATH = 'scripts/migrations/v033_saas_pricing_tiers.js';

const SEED_TIERS = [
  { label: '0-99', min_clients: 0, max_clients: 99, price: 100.0 },
  { label: '100-150', min_clients: 100, max_clients: 150, price: 150.0 },
  { label: '151-200', min_clients: 151, max_clients: 200, price: 200.0 },
  { label: '201-250', min_clients: 201, max_clients: 250, price: 250.0 },
  { label: '251-300', min_clients: 251, max_clients: 300, price: 300.0 },
  { label: '301-350', min_clients: 301, max_clients: 350, price: 350.0 },
  { label: '351-400', min_clients: 351, max_clients: 400, price: 400.0 },
  { label: '401-450', min_clients: 401, max_clients: 450, price: 450.0 },
  { label: '451-500', min_clients: 451, max_clients: 500, price: 500.0 },
  { label: '501-600', min_clients: 501, max_clients: 600, price: 600.0 },
  { label: '600+', min_clients: 601, max_clients: null, price: null },
];

async function applyCore(conn) {
  console.log('\nAplicando v033 em: provix_core');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_core\`.\`saas_pricing_tiers\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`label\` VARCHAR(20) NOT NULL,
      \`min_clients\` INT UNSIGNED NOT NULL,
      \`max_clients\` INT UNSIGNED NULL,
      \`price\` DECIMAL(10,2) NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: provix_core.saas_pricing_tiers');

  const [existing] = await conn.query(
    'SELECT COUNT(*) AS cnt FROM `provix_core`.`saas_pricing_tiers`',
  );
  if (Number(existing[0].cnt) === 0) {
    for (const tier of SEED_TIERS) {
      await conn.query(
        `INSERT INTO \`provix_core\`.\`saas_pricing_tiers\`
          (label, min_clients, max_clients, price, is_active)
         VALUES (?, ?, ?, ?, 1)`,
        [tier.label, tier.min_clients, tier.max_clients, tier.price],
      );
    }
    console.log(`  OK: seed ${SEED_TIERS.length} faixas inseridas`);
  } else {
    console.log('  SKIP: faixas ja existem, seed nao reaplicado');
  }
}

async function run() {
  const conn = await getConnection();

  await ensureControlTables(conn);

  await conn.query(
    `
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, ?, ?, 'testing')
  `,
    [VERSION, 'Faixas de preco SaaS por quantidade de clientes ativos', SCRIPT_PATH],
  );

  await applyCore(conn);
  console.log('\nv033 aplicada com sucesso.');
  await conn.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
