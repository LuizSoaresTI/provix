/**
 * Provix — Migration v037
 * Portadores multi-conta — gateway_configs unificado (inclui internal), payment_account_id
 *
 * USO:
 *   node scripts/migrations/v037_payment_accounts_multi.js --slug=bflink
 *   node scripts/migrations/v037_payment_accounts_multi.js --slug=superget_ref
 *   node scripts/migrations/v037_payment_accounts_multi.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v037';
const SCRIPT_PATH = 'scripts/migrations/v037_payment_accounts_multi.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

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

async function fkExists(conn, schema, table, constraintName) {
  const [rows] = await conn.query(
    `
    SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?
      AND CONSTRAINT_TYPE = 'FOREIGN KEY'
    LIMIT 1
  `,
    [schema, table, constraintName],
  );
  return rows.length > 0;
}

async function alterGatewayEnumIncludeInternal(conn, schema) {
  const [cols] = await conn.query(
    `
    SELECT COLUMN_TYPE, COLLATION_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'gateway_configs' AND COLUMN_NAME = 'gateway'
    LIMIT 1
  `,
    [schema],
  );
  if (!cols.length) return;

  const columnType = String(cols[0].COLUMN_TYPE || '');
  const collation = cols[0].COLLATION_NAME;
  const needsInternal = !columnType.includes("'internal'");
  const needsCollation = collation !== 'utf8mb4_unicode_ci';

  if (!needsInternal && !needsCollation) {
    console.log('  SKIP: gateway_configs.gateway ja inclui internal e collation correta');
    return;
  }

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`gateway_configs\`
      MODIFY COLUMN \`gateway\`
        ENUM('efi','asaas','sicoob','internal') NOT NULL
        COLLATE utf8mb4_unicode_ci
  `);
  console.log('  OK: gateway_configs.gateway — ENUM + internal, collation utf8mb4_unicode_ci');
}

async function migrateInternalBillingConfig(conn, schema) {
  const hasInternalTable = await tableExists(conn, schema, 'internal_billing_config');
  if (!hasInternalTable) {
    console.log('  SKIP: internal_billing_config nao existe');
    return;
  }

  const [internalRows] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`internal_billing_config\``,
  );
  if (!internalRows[0].c) {
    console.log('  SKIP: internal_billing_config vazia');
    return;
  }

  const [existingInternal] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`gateway_configs\` WHERE gateway = 'internal'`,
  );
  if (existingInternal[0].c > 0) {
    console.log('  SKIP: gateway_configs ja possui conta internal');
    return;
  }

  const hasFine = await columnExists(conn, schema, 'gateway_configs', 'fine_percent');
  const hasDaily = await columnExists(conn, schema, 'gateway_configs', 'daily_interest_percent');
  const hasApelido = await columnExists(conn, schema, 'gateway_configs', 'apelido');

  const [rows] = await conn.query(
    `SELECT id, pix_key, pix_key_type, merchant_name, merchant_city, fine_percent,
            daily_interest_percent, active
     FROM \`${schema}\`.\`internal_billing_config\`
     ORDER BY id ASC`,
  );

  let first = true;
  for (const row of rows) {
    const cols = ['gateway', 'sandbox', 'client_id', 'client_secret', 'pix_key', 'active', 'is_default'];
    const vals = [
      'internal',
      0,
      'internal',
      'internal',
      row.pix_key,
      row.active ? 1 : 0,
      first ? 1 : 0,
    ];

    if (hasApelido) {
      cols.push('apelido');
      vals.push(row.merchant_name || null);
    }
    if (hasFine) {
      cols.push('fine_percent');
      vals.push(row.fine_percent ?? 2.0);
    }
    if (hasDaily) {
      cols.push('daily_interest_percent');
      vals.push(row.daily_interest_percent ?? 0.033);
    }

    const placeholders = cols.map(() => '?').join(', ');
    await conn.query(
      `INSERT INTO \`${schema}\`.\`gateway_configs\` (${cols.map((c) => `\`${c}\``).join(', ')})
       VALUES (${placeholders})`,
      vals,
    );
    first = false;
  }

  console.log(`  OK: internal_billing_config migrada (${rows.length} linha(s))`);
}

async function markSingleGatewayDefaults(conn, schema) {
  const [types] = await conn.query(
    `
    SELECT gateway, COUNT(*) AS cnt,
           SUM(CASE WHEN is_default = 1 THEN 1 ELSE 0 END) AS defaults
    FROM \`${schema}\`.\`gateway_configs\`
    GROUP BY gateway
  `,
  );

  for (const row of types) {
    if (Number(row.cnt) === 1 && Number(row.defaults) === 0) {
      await conn.query(
        `
        UPDATE \`${schema}\`.\`gateway_configs\`
        SET is_default = 1
        WHERE gateway = ? AND is_default = 0
      `,
        [row.gateway],
      );
      console.log(`  OK: is_default=1 para unica conta gateway=${row.gateway}`);
    } else if (Number(row.cnt) > 1 && Number(row.defaults) === 0) {
      console.log(
        `  AVISO: gateway=${row.gateway} tem ${row.cnt} contas sem padrao — decisao manual necessaria`,
      );
    }
  }
}

async function backfillPaymentAccountId(conn, schema, table) {
  const hasCol = await columnExists(conn, schema, table, 'payment_account_id');
  if (!hasCol) return { updated: 0, unmatched: 0 };

  const [beforeUnmatched] = await conn.query(
    `
    SELECT COUNT(*) AS c FROM \`${schema}\`.\`${table}\`
    WHERE gateway IS NOT NULL AND payment_account_id IS NULL
  `,
  );

  const [result] = await conn.query(
    `
    UPDATE \`${schema}\`.\`${table}\` AS tgt
    JOIN \`${schema}\`.\`gateway_configs\` AS gc
      ON gc.gateway COLLATE utf8mb4_unicode_ci = tgt.gateway
      AND gc.is_default = 1
    SET tgt.payment_account_id = gc.id
    WHERE tgt.gateway IS NOT NULL
      AND tgt.payment_account_id IS NULL
  `,
  );

  const updated = result.affectedRows ?? 0;
  const unmatched = beforeUnmatched[0].c - updated;
  if (unmatched > 0) {
    console.log(`  AVISO: ${table} — ${unmatched} registro(s) com gateway sem conta padrao correspondente`);
  }
  console.log(`  OK: ${table}.payment_account_id backfill (${updated} atualizado(s))`);
  return { updated, unmatched };
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v037 em: ${schema}`);

  if (!(await tableExists(conn, schema, 'gateway_configs'))) {
    throw new Error(`Tabela gateway_configs nao existe em ${schema}`);
  }

  if (await indexExists(conn, schema, 'gateway_configs', 'uq_gateway')) {
    await conn.query(`ALTER TABLE \`${schema}\`.\`gateway_configs\` DROP INDEX \`uq_gateway\``);
    console.log('  OK: gateway_configs — removido UNIQUE uq_gateway');
  } else {
    console.log('  SKIP: uq_gateway ja ausente');
  }

  if (!(await columnExists(conn, schema, 'gateway_configs', 'apelido'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`gateway_configs\`
        ADD COLUMN \`apelido\` VARCHAR(100) NULL
        COMMENT 'Nome amigavel da conta portadora'
        AFTER \`gateway\`
    `);
    console.log('  OK: gateway_configs.apelido');
  } else {
    console.log('  SKIP: gateway_configs.apelido ja existe');
  }

  if (!(await columnExists(conn, schema, 'gateway_configs', 'is_default'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`gateway_configs\`
        ADD COLUMN \`is_default\` TINYINT(1) NOT NULL DEFAULT 0
        COMMENT 'Conta padrao para novos contratos deste tipo de gateway'
        AFTER \`active\`
    `);
    console.log('  OK: gateway_configs.is_default');
  } else {
    console.log('  SKIP: gateway_configs.is_default ja existe');
  }

  await alterGatewayEnumIncludeInternal(conn, schema);
  await migrateInternalBillingConfig(conn, schema);
  await markSingleGatewayDefaults(conn, schema);

  if (!(await columnExists(conn, schema, 'contracts', 'payment_account_id'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`contracts\`
        ADD COLUMN \`payment_account_id\` INT UNSIGNED NULL
        COMMENT 'Conta portadora especifica (FK gateway_configs)'
        AFTER \`gateway\`
    `);
    console.log('  OK: contracts.payment_account_id');
  } else {
    console.log('  SKIP: contracts.payment_account_id ja existe');
  }

  if (!(await fkExists(conn, schema, 'contracts', 'fk_contracts_payment_account'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`contracts\`
        ADD CONSTRAINT \`fk_contracts_payment_account\`
        FOREIGN KEY (\`payment_account_id\`) REFERENCES \`${schema}\`.\`gateway_configs\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE
    `);
    console.log('  OK: contracts FK fk_contracts_payment_account');
  } else {
    console.log('  SKIP: fk_contracts_payment_account ja existe');
  }

  await backfillPaymentAccountId(conn, schema, 'contracts');

  if (!(await columnExists(conn, schema, 'invoices', 'payment_account_id'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`invoices\`
        ADD COLUMN \`payment_account_id\` INT UNSIGNED NULL
        COMMENT 'Conta portadora especifica (FK gateway_configs)'
        AFTER \`gateway\`
    `);
    console.log('  OK: invoices.payment_account_id');
  } else {
    console.log('  SKIP: invoices.payment_account_id ja existe');
  }

  if (!(await fkExists(conn, schema, 'invoices', 'fk_invoices_payment_account'))) {
    await conn.query(`
      ALTER TABLE \`${schema}\`.\`invoices\`
        ADD CONSTRAINT \`fk_invoices_payment_account\`
        FOREIGN KEY (\`payment_account_id\`) REFERENCES \`${schema}\`.\`gateway_configs\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE
    `);
    console.log('  OK: invoices FK fk_invoices_payment_account');
  } else {
    console.log('  SKIP: fk_invoices_payment_account ja existe');
  }

  await backfillPaymentAccountId(conn, schema, 'invoices');

  console.log(`\n  v037 aplicada com sucesso em: ${schema}`);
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
      'Portadores multi-conta — apelido, is_default, payment_account_id, gateway internal unificado',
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
    console.log('Uso: node v037_payment_accounts_multi.js --slug=bflink | --slug=superget_ref | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v037.');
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
  console.log('\nMigration v037 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
