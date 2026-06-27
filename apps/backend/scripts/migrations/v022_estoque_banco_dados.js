/**
 * Provix — Migration v022
 * Estoque — locais, produtos, itens rastreados, movimentacoes e vinculo com contratos
 *
 * USO:
 *   node scripts/migrations/v022_estoque_banco_dados.js --slug=bflink
 *   node scripts/migrations/v022_estoque_banco_dados.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v022';
const SCRIPT_PATH = 'scripts/migrations/v022_estoque_banco_dados.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v022 em: ${schema}`);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`stock_locations\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(150) NOT NULL,
      \`type\` ENUM('almoxarifado_central','escritorio_local','outro') NOT NULL DEFAULT 'outro',
      \`city\` VARCHAR(100) NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_stock_locations_type\` (\`type\`),
      KEY \`idx_stock_locations_active\` (\`is_active\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: stock_locations');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`stock_products\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`internal_code\` VARCHAR(50) NULL,
      \`name\` VARCHAR(200) NOT NULL,
      \`barcode\` VARCHAR(50) NULL,
      \`category\` VARCHAR(100) NULL,
      \`manufacturer\` VARCHAR(100) NULL,
      \`unit_cost\` DECIMAL(10,2) NULL,
      \`unit_price\` DECIMAL(10,2) NULL,
      \`unit_of_measure\` VARCHAR(20) NOT NULL DEFAULT 'unidade',
      \`tracks_serial\` TINYINT(1) NOT NULL DEFAULT 0,
      \`min_stock_alert\` INT UNSIGNED NULL,
      \`default_location_id\` INT UNSIGNED NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_stock_products_internal_code\` (\`internal_code\`),
      KEY \`idx_stock_products_barcode\` (\`barcode\`),
      KEY \`idx_stock_products_category\` (\`category\`),
      KEY \`idx_stock_products_tracks_serial\` (\`tracks_serial\`),
      KEY \`idx_stock_products_default_location\` (\`default_location_id\`),
      CONSTRAINT \`fk_stock_products_default_location\`
        FOREIGN KEY (\`default_location_id\`) REFERENCES \`${schema}\`.\`stock_locations\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: stock_products');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`stock_items\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`product_id\` INT UNSIGNED NOT NULL,
      \`serial_number\` VARCHAR(100) NULL,
      \`tombamento_code\` VARCHAR(20) NOT NULL,
      \`status\` ENUM('em_estoque','com_tecnico','instalado_cliente','com_defeito','devolvido_fornecedor','baixado')
        NOT NULL DEFAULT 'em_estoque',
      \`current_location_id\` INT UNSIGNED NULL,
      \`current_technician_id\` INT UNSIGNED NULL,
      \`notes\` TEXT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_stock_items_tombamento_code\` (\`tombamento_code\`),
      KEY \`idx_stock_items_product\` (\`product_id\`),
      KEY \`idx_stock_items_status\` (\`status\`),
      KEY \`idx_stock_items_location\` (\`current_location_id\`),
      KEY \`idx_stock_items_technician\` (\`current_technician_id\`),
      CONSTRAINT \`fk_stock_items_product\`
        FOREIGN KEY (\`product_id\`) REFERENCES \`${schema}\`.\`stock_products\` (\`id\`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_stock_items_location\`
        FOREIGN KEY (\`current_location_id\`) REFERENCES \`${schema}\`.\`stock_locations\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_stock_items_technician\`
        FOREIGN KEY (\`current_technician_id\`) REFERENCES \`${schema}\`.\`isp_users\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: stock_items');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`stock_movements\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`movement_type\` ENUM(
        'entrada_compra',
        'entrada_correcao',
        'entrada_devolucao_cliente',
        'entrada_devolucao_tecnico',
        'saida_correcao',
        'saida_tecnico',
        'saida_cliente',
        'saida_baixa',
        'transferencia'
      ) NOT NULL,
      \`item_id\` INT UNSIGNED NULL,
      \`product_id\` INT UNSIGNED NULL,
      \`quantity\` DECIMAL(10,2) NULL,
      \`origin_location_id\` INT UNSIGNED NULL,
      \`destination_location_id\` INT UNSIGNED NULL,
      \`destination_technician_id\` INT UNSIGNED NULL,
      \`contract_id\` INT UNSIGNED NULL,
      \`performed_by_user_id\` INT UNSIGNED NULL,
      \`occurred_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`notes\` TEXT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_stock_movements_type\` (\`movement_type\`),
      KEY \`idx_stock_movements_item\` (\`item_id\`),
      KEY \`idx_stock_movements_product\` (\`product_id\`),
      KEY \`idx_stock_movements_contract\` (\`contract_id\`),
      KEY \`idx_stock_movements_occurred_at\` (\`occurred_at\`),
      KEY \`idx_stock_movements_origin\` (\`origin_location_id\`),
      KEY \`idx_stock_movements_destination\` (\`destination_location_id\`),
      CONSTRAINT \`fk_stock_movements_item\`
        FOREIGN KEY (\`item_id\`) REFERENCES \`${schema}\`.\`stock_items\` (\`id\`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_stock_movements_product\`
        FOREIGN KEY (\`product_id\`) REFERENCES \`${schema}\`.\`stock_products\` (\`id\`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_stock_movements_origin_location\`
        FOREIGN KEY (\`origin_location_id\`) REFERENCES \`${schema}\`.\`stock_locations\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_stock_movements_destination_location\`
        FOREIGN KEY (\`destination_location_id\`) REFERENCES \`${schema}\`.\`stock_locations\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_stock_movements_destination_technician\`
        FOREIGN KEY (\`destination_technician_id\`) REFERENCES \`${schema}\`.\`isp_users\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_stock_movements_contract\`
        FOREIGN KEY (\`contract_id\`) REFERENCES \`${schema}\`.\`contracts\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_stock_movements_performed_by\`
        FOREIGN KEY (\`performed_by_user_id\`) REFERENCES \`${schema}\`.\`isp_users\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: stock_movements');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`contract_stock_items\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`stock_item_id\` INT UNSIGNED NOT NULL,
      \`installed_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`removed_at\` DATETIME NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_contract_stock_items_contract\` (\`contract_id\`),
      KEY \`idx_contract_stock_items_item\` (\`stock_item_id\`),
      KEY \`idx_contract_stock_items_installed\` (\`installed_at\`),
      CONSTRAINT \`fk_contract_stock_items_contract\`
        FOREIGN KEY (\`contract_id\`) REFERENCES \`${schema}\`.\`contracts\` (\`id\`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_contract_stock_items_item\`
        FOREIGN KEY (\`stock_item_id\`) REFERENCES \`${schema}\`.\`stock_items\` (\`id\`)
        ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: contract_stock_items');

  console.log(`\n  v022 aplicada com sucesso em: ${schema}`);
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
      'Estoque — stock_locations, stock_products, stock_items, stock_movements, contract_stock_items',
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
    console.log('Uso: node v022_estoque_banco_dados.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v022.');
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
  console.log('\nMigration v022 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
