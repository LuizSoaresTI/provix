/**
 * Provix — Migration v014
 * NFCom Grupos Fiscais — tabela nfcom_grupos_fiscais + vínculo em service_plans e contracts
 *
 * USO:
 *   node scripts/migrations/v014_nfcom_grupos_fiscais.js --slug=bflink
 *   node scripts/migrations/v014_nfcom_grupos_fiscais.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v014';
const SCRIPT_PATH = 'scripts/migrations/v014_nfcom_grupos_fiscais.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v014 em: ${schema}`);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`nfcom_grupos_fiscais\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`nome\` VARCHAR(100) NOT NULL COMMENT 'Ex: SCM Simples Nacional, SCM Lucro Presumido RN',
      \`descricao\` VARCHAR(255) NULL,
      \`crt\` TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT '1=Simples Nacional, 3=Lucro Presumido/Real',
      \`tipo_servico\` ENUM('SCM','SVA','STFC','SeAC','Outros') NOT NULL DEFAULT 'SCM',
      \`cst_icms\` VARCHAR(3) NOT NULL DEFAULT '90' COMMENT '90=SN sem destaque, 00=trib integral, 40=isento',
      \`aliquota_icms\` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
      \`aliquota_pis\` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
      \`aliquota_cofins\` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
      \`aliquota_fust\` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
      \`aliquota_funttel\` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
      \`cfop\` VARCHAR(4) NOT NULL DEFAULT '5307',
      \`cclass\` VARCHAR(20) NULL COMMENT 'Classificacao NFCom ex: 0100401',
      \`cst_ibscbs\` VARCHAR(3) NOT NULL DEFAULT '400' COMMENT '010=tributacao normal, 400=isencao/SN',
      \`cclasstrib\` VARCHAR(20) NULL COMMENT 'Codigo classificacao tributaria IBS/CBS da tabela SVRS',
      \`aliquota_ibsuf\` DECIMAL(5,2) NOT NULL DEFAULT 0.00 COMMENT 'IBS estadual',
      \`aliquota_ibsmun\` DECIMAL(5,2) NOT NULL DEFAULT 0.00 COMMENT 'IBS municipal',
      \`aliquota_cbs\` DECIMAL(5,2) NOT NULL DEFAULT 0.90 COMMENT 'CBS (0.90 em 2026 para Regime Normal)',
      \`ativo\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      INDEX \`idx_grupos_fiscais_crt\` (\`crt\`),
      INDEX \`idx_grupos_fiscais_ativo\` (\`ativo\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: nfcom_grupos_fiscais');

  await conn.query(`
    INSERT INTO \`${schema}\`.\`nfcom_grupos_fiscais\`
      (nome, descricao, crt, tipo_servico, cst_icms, aliquota_icms, aliquota_pis,
       aliquota_cofins, aliquota_fust, aliquota_funttel, cfop, cclass,
       cst_ibscbs, cclasstrib, aliquota_ibsuf, aliquota_ibsmun, aliquota_cbs, ativo)
    SELECT
      'SCM Simples Nacional', 'Grupo padrao para provedores optantes pelo Simples Nacional',
      1, 'SCM', '90', 0.00, 0.00, 0.00, 0.00, 0.00, '5307', '0100401',
      '400', NULL, 0.00, 0.00, 0.00, 1
    WHERE NOT EXISTS (
      SELECT 1 FROM \`${schema}\`.\`nfcom_grupos_fiscais\` WHERE nome = 'SCM Simples Nacional'
    )
  `);
  console.log('  OK: seed SCM Simples Nacional');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`service_plans\`
      ADD COLUMN IF NOT EXISTS \`nfcom_grupo_fiscal_id\` INT UNSIGNED NULL
      COMMENT 'Grupo fiscal NFCom padrao para contratos deste plano'
      AFTER \`is_active\`
  `);
  console.log('  OK: service_plans.nfcom_grupo_fiscal_id');

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`contracts\`
      ADD COLUMN IF NOT EXISTS \`nfcom_grupo_fiscal_id\` INT UNSIGNED NULL
      COMMENT 'Override individual de grupo fiscal NFCom para este contrato'
      AFTER \`notes\`
  `);
  console.log('  OK: contracts.nfcom_grupo_fiscal_id');

  console.log(`\n  v014 aplicada com sucesso em: ${schema}`);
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
      'NFCom Grupos Fiscais — tabela nfcom_grupos_fiscais + vinculo em service_plans e contracts',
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
    console.log('Uso: node v014_nfcom_grupos_fiscais.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v014.');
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
  console.log('\nMigration v014 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
