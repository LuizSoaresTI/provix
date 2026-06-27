/**
 * Provix — Migration v009
 * Modulo 12 — Financeiro da Empresa (tabelas fin_* + categorias fixas)
 *
 * USO:
 *   node scripts/migrations/v009_financeiro_empresa.js --slug=bflink
 *   node scripts/migrations/v009_financeiro_empresa.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v009';
const SCRIPT_PATH = 'scripts/migrations/v009_financeiro_empresa.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function seedDefaultCategories(conn, schema) {
  const [catCount] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`fin_categories\``,
  );
  if (catCount[0].c > 0) {
    console.log('  SKIP: categorias fixas ja existem');
    return;
  }

  await conn.query(`
    INSERT INTO \`${schema}\`.\`fin_categories\` (\`name\`, \`type\`, \`is_default\`) VALUES
      ('Energia', 'expense', 1),
      ('Aluguel de Postes', 'expense', 1),
      ('Financiamento', 'expense', 1),
      ('Infraestrutura', 'expense', 1),
      ('Pessoal', 'expense', 1),
      ('Material e Equipamento', 'expense', 1),
      ('Servicos', 'expense', 1),
      ('Impostos', 'expense', 1),
      ('Outros', 'expense', 1),
      ('Venda de Equipamento', 'revenue', 1),
      ('Servico Avulso', 'revenue', 1),
      ('Outras Receitas', 'revenue', 1)
  `);
  console.log('  OK: fin_categories — categorias fixas inseridas');

  await conn.query(`
    INSERT INTO \`${schema}\`.\`fin_expense_subtypes\` (\`category_id\`, \`name\`, \`is_default\`)
    SELECT id, 'Veiculo', 1 FROM \`${schema}\`.\`fin_categories\`
    WHERE name = 'Financiamento' AND is_default = 1
  `);
  await conn.query(`
    INSERT INTO \`${schema}\`.\`fin_expense_subtypes\` (\`category_id\`, \`name\`, \`is_default\`)
    SELECT id, 'Equipamento de Rede', 1 FROM \`${schema}\`.\`fin_categories\`
    WHERE name = 'Financiamento' AND is_default = 1
  `);
  await conn.query(`
    INSERT INTO \`${schema}\`.\`fin_expense_subtypes\` (\`category_id\`, \`name\`, \`is_default\`)
    SELECT id, 'Emprestimo Bancario', 1 FROM \`${schema}\`.\`fin_categories\`
    WHERE name = 'Financiamento' AND is_default = 1
  `);
  console.log('  OK: fin_expense_subtypes — sub-tipos de Financiamento inseridos');
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v009 em: ${schema}`);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_categories\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(100) NOT NULL,
      \`type\` ENUM('expense', 'revenue') NOT NULL,
      \`is_default\` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = categoria fixa do sistema',
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: fin_categories');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_expense_subtypes\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`category_id\` INT UNSIGNED NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`is_default\` TINYINT(1) NOT NULL DEFAULT 0,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_expense_subtypes_category\` (\`category_id\`),
      CONSTRAINT \`fk_fin_expense_subtypes_category\`
        FOREIGN KEY (\`category_id\`) REFERENCES \`${schema}\`.\`fin_categories\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: fin_expense_subtypes');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_accounts_payable\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`category_id\` INT UNSIGNED NOT NULL,
      \`subtype_id\` INT UNSIGNED NULL,
      \`description\` VARCHAR(255) NOT NULL,
      \`supplier\` VARCHAR(150) NULL COMMENT 'Nome do fornecedor',
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`due_date\` DATE NOT NULL,
      \`status\` ENUM('pending', 'paid', 'overdue', 'cancelled') NOT NULL DEFAULT 'pending',
      \`paid_at\` DATETIME NULL,
      \`paid_amount\` DECIMAL(10,2) NULL,
      \`payment_method\` VARCHAR(50) NULL,
      \`notes\` TEXT NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_accounts_payable_category\` (\`category_id\`),
      KEY \`idx_fin_accounts_payable_status\` (\`status\`),
      KEY \`idx_fin_accounts_payable_due_date\` (\`due_date\`),
      CONSTRAINT \`fk_fin_accounts_payable_category\`
        FOREIGN KEY (\`category_id\`) REFERENCES \`${schema}\`.\`fin_categories\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: fin_accounts_payable');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_accounts_receivable\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`type\` ENUM('equipment_sale', 'service', 'other') NOT NULL,
      \`description\` VARCHAR(255) NOT NULL,
      \`client_id\` INT UNSIGNED NULL COMMENT 'Opcional — vinculo com cliente',
      \`client_name\` VARCHAR(150) NULL,
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`due_date\` DATE NOT NULL,
      \`status\` ENUM('pending', 'received', 'overdue', 'cancelled') NOT NULL DEFAULT 'pending',
      \`received_at\` DATETIME NULL,
      \`received_amount\` DECIMAL(10,2) NULL,
      \`payment_method\` VARCHAR(50) NULL,
      \`notes\` TEXT NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_accounts_receivable_status\` (\`status\`),
      KEY \`idx_fin_accounts_receivable_due_date\` (\`due_date\`),
      KEY \`idx_fin_accounts_receivable_client\` (\`client_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: fin_accounts_receivable');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_transactions\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`type\` ENUM('income', 'expense') NOT NULL,
      \`category_id\` INT UNSIGNED NULL,
      \`description\` VARCHAR(255) NOT NULL,
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`transaction_date\` DATE NOT NULL,
      \`payment_method\` VARCHAR(50) NULL,
      \`notes\` TEXT NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_transactions_type\` (\`type\`),
      KEY \`idx_fin_transactions_date\` (\`transaction_date\`),
      KEY \`idx_fin_transactions_category\` (\`category_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: fin_transactions');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_financing\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`type\` ENUM('vehicle', 'equipment', 'loan') NOT NULL
        COMMENT 'vehicle=Veiculo, equipment=Equipamento de Rede, loan=Emprestimo Bancario',
      \`description\` VARCHAR(255) NOT NULL,
      \`total_amount\` DECIMAL(10,2) NOT NULL COMMENT 'Valor total financiado',
      \`down_payment\` DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT 'Valor de entrada',
      \`interest_rate\` DECIMAL(5,4) NOT NULL COMMENT 'Taxa de juros mensal ex: 0.0199 = 1.99%',
      \`iof\` DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT 'Valor do IOF',
      \`installments_count\` INT UNSIGNED NOT NULL COMMENT 'Numero de parcelas',
      \`start_date\` DATE NOT NULL COMMENT 'Data da primeira parcela',
      \`status\` ENUM('active', 'paid_off', 'cancelled') NOT NULL DEFAULT 'active',
      \`notes\` TEXT NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_financing_status\` (\`status\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: fin_financing');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_financing_installments\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`financing_id\` INT UNSIGNED NOT NULL,
      \`installment_number\` INT UNSIGNED NOT NULL COMMENT 'Numero da parcela ex: 1, 2, 3',
      \`due_date\` DATE NOT NULL,
      \`principal_amount\` DECIMAL(10,2) NOT NULL COMMENT 'Valor do principal',
      \`interest_amount\` DECIMAL(10,2) NOT NULL COMMENT 'Valor dos juros',
      \`total_amount\` DECIMAL(10,2) NOT NULL COMMENT 'Principal + juros',
      \`remaining_balance\` DECIMAL(10,2) NOT NULL COMMENT 'Saldo devedor apos pagamento',
      \`status\` ENUM('pending', 'paid', 'overdue') NOT NULL DEFAULT 'pending',
      \`paid_at\` DATETIME NULL,
      \`paid_amount\` DECIMAL(10,2) NULL,
      \`payment_method\` VARCHAR(50) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_financing_installments_financing\` (\`financing_id\`),
      KEY \`idx_fin_financing_installments_status\` (\`status\`),
      KEY \`idx_fin_financing_installments_due_date\` (\`due_date\`),
      CONSTRAINT \`fk_fin_financing_installments_financing\`
        FOREIGN KEY (\`financing_id\`) REFERENCES \`${schema}\`.\`fin_financing\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: fin_financing_installments');

  await seedDefaultCategories(conn, schema);

  console.log(`\n  v009 aplicada com sucesso em: ${schema}`);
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
      'Modulo 12 Financeiro da Empresa — tabelas fin_* e categorias fixas',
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
    console.log('Uso: node v009_financeiro_empresa.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v009.');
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
  console.log('\nMigration v009 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
