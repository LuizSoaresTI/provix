/**
 * Provix — Migration v018
 * VPN WireGuard — tabela vpn_peers (provix_core) + colunas VPN na tabela nas
 *
 * USO:
 *   node scripts/migrations/v018_vpn_banco_dados.js --slug=bflink
 *   node scripts/migrations/v018_vpn_banco_dados.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v018';
const SCRIPT_PATH = 'scripts/migrations/v018_vpn_banco_dados.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

let coreApplied = false;

async function applyCore(conn) {
  if (coreApplied) return;
  console.log('\nAplicando v018 em: provix_core');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_core\`.\`vpn_peers\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`provider_slug\` VARCHAR(100) NOT NULL,
      \`tunnel_ip\` VARCHAR(15) NOT NULL,
      \`public_key\` VARCHAR(44) NOT NULL,
      \`status\` ENUM('pending','active','revoked') NOT NULL DEFAULT 'pending',
      \`provisioning_token\` VARCHAR(64) NULL,
      \`provisioning_token_expires_at\` DATETIME NULL,
      \`provisioning_token_used_at\` DATETIME NULL,
      \`last_handshake_at\` DATETIME NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_vpn_peers_provider_slug\` (\`provider_slug\`),
      UNIQUE KEY \`uq_vpn_peers_tunnel_ip\` (\`tunnel_ip\`),
      UNIQUE KEY \`uq_vpn_peers_public_key\` (\`public_key\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: provix_core.vpn_peers');

  coreApplied = true;
}

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v018 em: ${schema}`);

  await applyCore(conn);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`nas\`
      ADD COLUMN IF NOT EXISTS \`connection_type\` ENUM('direct','vpn') NOT NULL DEFAULT 'direct',
      ADD COLUMN IF NOT EXISTS \`vpn_tunnel_ip\` VARCHAR(15) NULL
  `);
  console.log('  OK: nas.connection_type, nas.vpn_tunnel_ip');

  console.log(`\n  v018 aplicada com sucesso em: ${schema}`);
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
      'VPN WireGuard — vpn_peers (provix_core) + colunas connection_type e vpn_tunnel_ip em nas',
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
    console.log('Uso: node v018_vpn_banco_dados.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v018.');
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
  console.log('\nMigration v018 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
