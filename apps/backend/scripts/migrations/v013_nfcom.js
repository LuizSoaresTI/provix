/**
 * Provix — Migration v013
 * NFCom — tabela nfcoms + colunas fiscais em provider_settings + clients
 *
 * USO:
 *   node scripts/migrations/v013_nfcom.js --slug=bflink
 *   node scripts/migrations/v013_nfcom.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v013';
const SCRIPT_PATH = 'scripts/migrations/v013_nfcom.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v013 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`provider_settings\`
      ADD COLUMN IF NOT EXISTS \`nfcom_ativo\` TINYINT(1) NOT NULL DEFAULT 0 AFTER \`promise_max_per_month\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_ambiente\` ENUM('homologacao','producao') NOT NULL DEFAULT 'homologacao' AFTER \`nfcom_ativo\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_serie\` VARCHAR(3) NOT NULL DEFAULT '1' AFTER \`nfcom_ambiente\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_regime\` ENUM('simples','presumido','real') NOT NULL DEFAULT 'simples' AFTER \`nfcom_serie\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_aliquota_icms\` DECIMAL(5,2) NOT NULL DEFAULT 0.00 AFTER \`nfcom_regime\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_aliquota_pis\` DECIMAL(5,2) NOT NULL DEFAULT 0.00 AFTER \`nfcom_aliquota_icms\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_aliquota_cofins\` DECIMAL(5,2) NOT NULL DEFAULT 0.00 AFTER \`nfcom_aliquota_pis\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_cclass\` VARCHAR(20) NULL AFTER \`nfcom_aliquota_cofins\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_cfop\` VARCHAR(4) NOT NULL DEFAULT '5307' AFTER \`nfcom_cclass\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_inscricao_estadual\` VARCHAR(30) NULL AFTER \`nfcom_cfop\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_cert_senha\` VARCHAR(500) NULL AFTER \`nfcom_inscricao_estadual\`
  `);
  console.log('  OK: provider_settings — colunas nfcom_*');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`clients\`
      ADD COLUMN IF NOT EXISTS \`ie_indicador\` ENUM('contribuinte','nao_contribuinte','isento') NOT NULL DEFAULT 'nao_contribuinte' AFTER \`notes\`,
      ADD COLUMN IF NOT EXISTS \`nfcom_automatica\` TINYINT(1) NOT NULL DEFAULT 1 AFTER \`ie_indicador\`
  `);
  console.log('  OK: clients — ie_indicador, nfcom_automatica');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`nfcoms\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`invoice_id\` INT UNSIGNED NOT NULL,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`client_id\` INT UNSIGNED NOT NULL,
      \`competencia\` CHAR(7) NOT NULL COMMENT 'formato YYYY-MM',
      \`numero\` INT UNSIGNED NOT NULL,
      \`serie\` VARCHAR(3) NOT NULL DEFAULT '1',
      \`chave_acesso\` VARCHAR(44) NULL,
      \`protocolo\` VARCHAR(50) NULL,
      \`tipo\` ENUM('normal','cancelamento','substituicao') NOT NULL DEFAULT 'normal',
      \`status\` ENUM('pendente','autorizada','rejeitada','cancelada','substituida') NOT NULL DEFAULT 'pendente',
      \`chave_substituida\` VARCHAR(44) NULL COMMENT 'chave da NFCom substituida (substituicao)',
      \`motivo_cancelamento\` VARCHAR(255) NULL,
      \`xml_enviado\` LONGTEXT NULL,
      \`xml_retorno\` LONGTEXT NULL,
      \`valor\` DECIMAL(10,2) NOT NULL,
      \`ambiente\` ENUM('homologacao','producao') NOT NULL DEFAULT 'homologacao',
      \`erro_codigo\` VARCHAR(10) NULL,
      \`erro_mensagem\` VARCHAR(500) NULL,
      \`emitida_at\` DATETIME NULL,
      \`cancelada_at\` DATETIME NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uk_nfcoms_chave\` (\`chave_acesso\`),
      INDEX \`idx_nfcoms_invoice\` (\`invoice_id\`),
      INDEX \`idx_nfcoms_client\` (\`client_id\`),
      INDEX \`idx_nfcoms_competencia\` (\`competencia\`),
      INDEX \`idx_nfcoms_status\` (\`status\`),
      INDEX \`idx_nfcoms_tipo\` (\`tipo\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: nfcoms');

  console.log(`\n  v013 aplicada com sucesso em: ${schema}`);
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
      'NFCom — tabela nfcoms + colunas fiscais em provider_settings + ie_indicador e nfcom_automatica em clients',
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
    console.log('Uso: node v013_nfcom.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v013.');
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
  console.log('\nMigration v013 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
