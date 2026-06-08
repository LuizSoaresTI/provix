/**
 * Provix — Migration v004
 * Colunas e tabelas adicionadas em junho/2026
 *
 * Usa IF NOT EXISTS em todos os comandos — seguro para rodar
 * mesmo que ja exista no bflink ou em outros provedores.
 *
 * USO:
 *   node scripts/migrations/v004_junho_2026.js --slug=bflink
 *   node scripts/migrations/v004_junho_2026.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v004';
const SCRIPT_PATH = 'scripts/migrations/v004_junho_2026.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v004 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`contracts\`
      ADD COLUMN IF NOT EXISTS \`gateway\`
        ENUM('efi','asaas','internal') NULL
        COMMENT 'Gateway de pagamento do contrato',
      ADD COLUMN IF NOT EXISTS \`payment_type\`
        ENUM('boleto','carne') NULL
        COMMENT 'Tipo de pagamento — boleto avulso ou carne',
      ADD COLUMN IF NOT EXISTS \`portal_password_hash\`
        VARCHAR(255) NULL
        COMMENT 'Senha de acesso do cliente a central do cliente',
      ADD COLUMN IF NOT EXISTS \`device_type\`
        ENUM('ont_huawei','router_mikrotik','router_tplink','router_other') NULL
        COMMENT 'Tipo de equipamento do cliente',
      ADD COLUMN IF NOT EXISTS \`device_access_port\`
        SMALLINT UNSIGNED NULL DEFAULT 80
        COMMENT 'Porta de acesso web ao equipamento'
  `);
  console.log('  OK: contracts — gateway, payment_type, portal_password_hash, device_type, device_access_port');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`invoices\`
      ADD COLUMN IF NOT EXISTS \`paid_by\`
        VARCHAR(150) NULL
        COMMENT 'Nome de quem realizou a baixa manual',
      ADD COLUMN IF NOT EXISTS \`paid_by_id\`
        INT UNSIGNED NULL
        COMMENT 'ID do usuario que realizou a baixa manual'
  `);
  console.log('  OK: invoices — paid_by, paid_by_id');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`clients\`
      ADD COLUMN IF NOT EXISTS \`asaas_customer_id\`
        VARCHAR(50) NULL
        COMMENT 'ID do cliente no Asaas (cus_XXXXXXXXX)'
  `);
  console.log('  OK: clients — asaas_customer_id');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`service_plans\`
      ADD COLUMN IF NOT EXISTS \`early_payment_discount\`
        DECIMAL(10,2) NULL
        COMMENT 'Desconto para pagamento ate o vencimento',
      ADD COLUMN IF NOT EXISTS \`mikrotik_profile\`
        VARCHAR(100) NULL
        COMMENT 'Nome do profile PPPoE no Mikrotik'
  `);
  console.log('  OK: service_plans — early_payment_discount, mikrotik_profile');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`gateway_configs\`
      ADD COLUMN IF NOT EXISTS \`auto_boleto\`
        TINYINT(1) NOT NULL DEFAULT 0
        COMMENT 'Gerar boleto automaticamente ao ativar contrato',
      ADD COLUMN IF NOT EXISTS \`auto_boleto_months\`
        TINYINT UNSIGNED NOT NULL DEFAULT 6
        COMMENT 'Quantidade de meses do carne (6 ou 12)',
      ADD COLUMN IF NOT EXISTS \`block_days_after_due\`
        TINYINT UNSIGNED NOT NULL DEFAULT 1
        COMMENT 'Dias de tolerancia apos vencimento antes de bloquear',
      ADD COLUMN IF NOT EXISTS \`fine_percent\`
        DECIMAL(5,2) NOT NULL DEFAULT 2.00
        COMMENT 'Percentual de multa por atraso',
      ADD COLUMN IF NOT EXISTS \`daily_interest_percent\`
        DECIMAL(5,3) NOT NULL DEFAULT 0.033
        COMMENT 'Percentual de juros diario por atraso'
  `);
  console.log('  OK: gateway_configs — colunas de cobranca');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`authorized_onus\` (
      \`id\`              INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`olt_id\`          INT UNSIGNED NOT NULL,
      \`contract_id\`     INT UNSIGNED NULL,
      \`sn_onu\`          VARCHAR(50) NOT NULL,
      \`vlan\`            SMALLINT UNSIGNED NULL,
      \`slot\`            TINYINT UNSIGNED NULL,
      \`port\`            TINYINT UNSIGNED NULL,
      \`ont_id\`          SMALLINT UNSIGNED NULL,
      \`lineprofile\`     VARCHAR(50) NULL,
      \`srvprofile\`      VARCHAR(50) NULL,
      \`template_id\`     INT UNSIGNED NULL,
      \`template_name\`   VARCHAR(100) NULL,
      \`provisioned_at\`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`status\`          ENUM('active','removed') NOT NULL DEFAULT 'active',
      \`removed_at\`      DATETIME NULL,
      \`created_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_olt_id\` (\`olt_id\`),
      KEY \`idx_contract_id\` (\`contract_id\`),
      KEY \`idx_sn_onu\` (\`sn_onu\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: authorized_onus — tabela');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`internal_billing_config\`
      ADD COLUMN IF NOT EXISTS \`fine_percent\`
        DECIMAL(5,2) NOT NULL DEFAULT 2.00
        COMMENT 'Percentual de multa por atraso',
      ADD COLUMN IF NOT EXISTS \`daily_interest_percent\`
        DECIMAL(5,3) NOT NULL DEFAULT 0.033
        COMMENT 'Percentual de juros diario por atraso'
  `);
  console.log('  OK: internal_billing_config — fine_percent, daily_interest_percent');

  console.log(`\n  v004 aplicada com sucesso em: ${schema}`);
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
      'Colunas junho/2026 — contracts, invoices, clients, service_plans, gateway_configs, internal_billing_config + tabela authorized_onus',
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
    console.log('Uso: node v004_junho_2026.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v004.');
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
  console.log('\nMigration v004 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
