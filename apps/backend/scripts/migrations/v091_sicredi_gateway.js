/**
 * Provix — Migration v091
 * Gateway Sicredi — ENUM em gateway_configs, contracts e invoices,
 * colunas da conta e tabelas de lote de importacao de boletos.
 *
 * Modelo: v064 (registro em schema_migrations, idempotencia, sem down destrutivo).
 *
 * USO:
 *   node scripts/migrations/v091_sicredi_gateway.js --slug=bflink
 *   node scripts/migrations/v091_sicredi_gateway.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v091';
const SCRIPT_PATH = 'scripts/migrations/v091_sicredi_gateway.js';
const REQUIRED_GATEWAY_VALUES = ['efi', 'asaas', 'sicoob', 'internal', 'lytex'];

const GATEWAY_COLUMNS = [
  ['sicredi_cooperativa', 'VARCHAR(4) NULL'],
  ['sicredi_posto', 'VARCHAR(2) NULL'],
  ['sicredi_codigo_beneficiario', 'VARCHAR(5) NULL'],
  ['sicredi_tipo_cobranca', "ENUM('HIBRIDO','NORMAL') NULL"],
  ['sicredi_webhook_token', 'VARCHAR(500) NULL'],
  ['qr_validade_apos_vencimento_dias', 'SMALLINT UNSIGNED NOT NULL DEFAULT 30'],
  ['reabrir_fatura_estorno', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['migracao_boletos_habilitada', 'TINYINT(1) NOT NULL DEFAULT 0'],
];

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function tableExists(conn, schema, table) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
    LIMIT 1
  `,
    [schema, table],
  );
  return rows.length > 0;
}

async function columnExists(conn, schema, table, column) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
    LIMIT 1
  `,
    [schema, table, column],
  );
  return rows.length > 0;
}

async function indexExists(conn, schema, table, indexName) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?
    LIMIT 1
  `,
    [schema, table, indexName],
  );
  return rows.length > 0;
}

async function constraintExists(conn, schema, table, name) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?
    LIMIT 1
  `,
    [schema, table, name],
  );
  return rows.length > 0;
}

function parseEnumValues(columnType) {
  return [...String(columnType).matchAll(/'((?:[^']|'')*)'/g)].map((match) =>
    match[1].replace(/''/g, "'"),
  );
}

function quoteEnum(values) {
  return values.map((value) => `'${String(value).replace(/'/g, "''")}'`).join(',');
}

async function addSicrediToGatewayEnum(conn, schema, table) {
  const [cols] = await conn.query(
    `
    SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLLATION_NAME
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = 'gateway'
    LIMIT 1
  `,
    [schema, table],
  );
  if (!cols.length) {
    throw new Error(`Coluna ${table}.gateway nao existe em ${schema}`);
  }

  const row = cols[0];
  const current = parseEnumValues(row.COLUMN_TYPE);
  const missing = REQUIRED_GATEWAY_VALUES.filter((value) => !current.includes(value));
  if (missing.length) {
    throw new Error(
      `ABORTADO ${schema}.${table}.gateway: faltam valores de migrations anteriores (${missing.join(', ')}). ` +
        `Atuais: ${current.join(', ') || '(vazio)'}. Nenhum valor foi acrescentado.`,
    );
  }
  if (current.includes('sicredi')) {
    console.log(`  SKIP: ${table}.gateway ja inclui sicredi`);
    return;
  }

  const next = current.concat(['sicredi']);
  const nullable = row.IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL';
  let defaultSql = '';
  const rawDefault = row.COLUMN_DEFAULT == null ? null : String(row.COLUMN_DEFAULT);
  if (rawDefault != null && rawDefault.toUpperCase() !== 'NULL') {
    defaultSql = ` DEFAULT '${rawDefault.replace(/'/g, "''")}'`;
  } else if (row.IS_NULLABLE === 'YES') {
    defaultSql = ' DEFAULT NULL';
  }
  const collation = row.COLLATION_NAME ? ` CHARACTER SET utf8mb4 COLLATE ${row.COLLATION_NAME}` : '';
  await conn.query(`
    ALTER TABLE \`${schema}\`.\`${table}\`
      MODIFY COLUMN \`gateway\` ENUM(${quoteEnum(next)})${collation} ${nullable}${defaultSql}
  `);
  console.log(`  OK: ${table}.gateway + sicredi`);
}

async function addGatewayColumns(conn, schema) {
  for (const [column, definition] of GATEWAY_COLUMNS) {
    if (await columnExists(conn, schema, 'gateway_configs', column)) {
      console.log(`  SKIP: gateway_configs.${column} ja existe`);
      continue;
    }
    await conn.query(
      `ALTER TABLE \`${schema}\`.\`gateway_configs\` ADD COLUMN \`${column}\` ${definition}`,
    );
    console.log(`  OK: gateway_configs.${column}`);
  }
}

async function ensureBatches(conn, schema) {
  if (!(await tableExists(conn, schema, 'boleto_import_batches'))) {
    await conn.query(`
      CREATE TABLE \`${schema}\`.\`boleto_import_batches\` (
        \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`payment_account_id\` INT UNSIGNED NOT NULL,
        \`gateway\` VARCHAR(20) NOT NULL,
        \`file_name\` VARCHAR(255) NULL,
        \`status\` ENUM('processando','concluido','erro') NOT NULL DEFAULT 'processando',
        \`total_linhas\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`total_vinculados\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`total_nao_vinculados\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`total_ja_pagos\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`total_erros\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`created_by_id\` INT UNSIGNED NULL,
        \`created_by\` VARCHAR(150) NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`finished_at\` DATETIME NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_boleto_import_batches_account_created\` (\`payment_account_id\`, \`created_at\`),
        CONSTRAINT \`fk_boleto_import_batches_account\`
          FOREIGN KEY (\`payment_account_id\`) REFERENCES \`${schema}\`.\`gateway_configs\` (\`id\`)
          ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('  OK: CREATE TABLE boleto_import_batches');
    return;
  }
  console.log('  SKIP: boleto_import_batches ja existe');
  if (!(await indexExists(conn, schema, 'boleto_import_batches', 'idx_boleto_import_batches_account_created'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`boleto_import_batches\`
        ADD INDEX \`idx_boleto_import_batches_account_created\` (\`payment_account_id\`, \`created_at\`)
    `);
    console.log('  OK: indice boleto_import_batches (payment_account_id, created_at)');
  }
  if (!(await constraintExists(conn, schema, 'boleto_import_batches', 'fk_boleto_import_batches_account'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`boleto_import_batches\`
        ADD CONSTRAINT \`fk_boleto_import_batches_account\`
        FOREIGN KEY (\`payment_account_id\`) REFERENCES \`${schema}\`.\`gateway_configs\` (\`id\`)
        ON DELETE RESTRICT
    `);
    console.log('  OK: FK boleto_import_batches.payment_account_id');
  }
}

async function ensureItems(conn, schema) {
  if (!(await tableExists(conn, schema, 'boleto_import_items'))) {
    await conn.query(`
      CREATE TABLE \`${schema}\`.\`boleto_import_items\` (
        \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`batch_id\` INT UNSIGNED NOT NULL,
        \`line_number\` INT UNSIGNED NOT NULL,
        \`nosso_numero\` VARCHAR(20) NULL,
        \`documento_pagador\` VARCHAR(14) NULL,
        \`valor\` DECIMAL(10,2) NULL,
        \`data_vencimento\` DATE NULL,
        \`invoice_id\` INT UNSIGNED NULL,
        \`resultado\` ENUM('vinculado','nao_vinculado','ja_pago','baixado','duplicado','erro') NOT NULL,
        \`mensagem\` VARCHAR(500) NULL,
        \`linha_original\` TEXT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_boleto_import_items_batch_resultado\` (\`batch_id\`, \`resultado\`),
        KEY \`idx_boleto_import_items_nosso_numero\` (\`nosso_numero\`),
        KEY \`idx_boleto_import_items_invoice\` (\`invoice_id\`),
        CONSTRAINT \`fk_boleto_import_items_batch\`
          FOREIGN KEY (\`batch_id\`) REFERENCES \`${schema}\`.\`boleto_import_batches\` (\`id\`)
          ON DELETE CASCADE,
        CONSTRAINT \`fk_boleto_import_items_invoice\`
          FOREIGN KEY (\`invoice_id\`) REFERENCES \`${schema}\`.\`invoices\` (\`id\`)
          ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('  OK: CREATE TABLE boleto_import_items');
    return;
  }
  console.log('  SKIP: boleto_import_items ja existe');
  if (!(await indexExists(conn, schema, 'boleto_import_items', 'idx_boleto_import_items_batch_resultado'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`boleto_import_items\`
        ADD INDEX \`idx_boleto_import_items_batch_resultado\` (\`batch_id\`, \`resultado\`)
    `);
    console.log('  OK: indice boleto_import_items (batch_id, resultado)');
  }
  if (!(await indexExists(conn, schema, 'boleto_import_items', 'idx_boleto_import_items_nosso_numero'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`boleto_import_items\`
        ADD INDEX \`idx_boleto_import_items_nosso_numero\` (\`nosso_numero\`)
    `);
    console.log('  OK: indice boleto_import_items (nosso_numero)');
  }
  if (!(await constraintExists(conn, schema, 'boleto_import_items', 'fk_boleto_import_items_batch'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`boleto_import_items\`
        ADD CONSTRAINT \`fk_boleto_import_items_batch\`
        FOREIGN KEY (\`batch_id\`) REFERENCES \`${schema}\`.\`boleto_import_batches\` (\`id\`)
        ON DELETE CASCADE
    `);
    console.log('  OK: FK boleto_import_items.batch_id');
  }
  if (!(await constraintExists(conn, schema, 'boleto_import_items', 'fk_boleto_import_items_invoice'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`boleto_import_items\`
        ADD CONSTRAINT \`fk_boleto_import_items_invoice\`
        FOREIGN KEY (\`invoice_id\`) REFERENCES \`${schema}\`.\`invoices\` (\`id\`)
        ON DELETE SET NULL
    `);
    console.log('  OK: FK boleto_import_items.invoice_id');
  }
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v091 em: ${schema}`);

  if (!(await tableExists(conn, schema, 'gateway_configs'))) {
    throw new Error(`Tabela gateway_configs nao existe em ${schema}`);
  }
  if (!(await tableExists(conn, schema, 'contracts'))) {
    throw new Error(`Tabela contracts nao existe em ${schema}`);
  }
  if (!(await tableExists(conn, schema, 'invoices'))) {
    throw new Error(`Tabela invoices nao existe em ${schema}`);
  }

  await addSicrediToGatewayEnum(conn, schema, 'gateway_configs');
  await addSicrediToGatewayEnum(conn, schema, 'contracts');
  await addSicrediToGatewayEnum(conn, schema, 'invoices');
  await addGatewayColumns(conn, schema);
  await ensureBatches(conn, schema);
  await ensureItems(conn, schema);

  console.log(`\n  v091 aplicada com sucesso em: ${schema}`);
}

/**
 * O v064 nao define down. Este down so registra: nao remove ENUM e nao faz DROP TABLE.
 * Nao e chamado por run().
 */
async function down() {
  console.log(
    'v091 down: o padrao v064 nao remove valor de ENUM e nao executa DROP TABLE. Nenhum objeto removido.',
  );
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
    [
      VERSION,
      'Gateway Sicredi — ENUM, colunas da conta e tabelas de importacao de boletos',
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
    console.log('Uso: node v091_sicredi_gateway.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v091.');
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
      await conn.end();
      process.exit(1);
    }
  }

  await conn.end();
  console.log('\nMigration v091 concluida!');
}

if (require.main === module) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { down };
