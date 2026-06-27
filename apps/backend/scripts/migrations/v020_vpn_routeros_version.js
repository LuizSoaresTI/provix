/**
 * Provix — Migration v020
 * VPN — routeros_version (6|7) + senha OpenVPN para RouterOS 6
 *
 * USO:
 *   node scripts/migrations/v020_vpn_routeros_version.js --slug=bflink
 *   node scripts/migrations/v020_vpn_routeros_version.js --slug=superget
 *   node scripts/migrations/v020_vpn_routeros_version.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v020';
const SCRIPT_PATH = 'scripts/migrations/v020_vpn_routeros_version.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

let coreApplied = false;

async function applyCore(conn) {
  if (coreApplied) return;
  console.log('\nAplicando v020 em: provix_core');

  await conn.query(`
    ALTER TABLE \`provix_core\`.\`vpn_peers\`
      ADD COLUMN IF NOT EXISTS \`routeros_version\` ENUM('6','7') NOT NULL DEFAULT '7' AFTER \`public_key\`,
      ADD COLUMN IF NOT EXISTS \`ovpn_password_encrypted\` VARCHAR(500) NULL AFTER \`private_key_encrypted\`
  `);
  console.log('  OK: vpn_peers.routeros_version, vpn_peers.ovpn_password_encrypted');

  coreApplied = true;
}

async function applyForProvider(conn, slug) {
  await applyCore(conn);
  console.log(`  Registrando v020 para provedor: ${slug}`);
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
      'VPN — routeros_version e ovpn_password_encrypted em vpn_peers',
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
    console.log('Uso: node v020_vpn_routeros_version.js --slug=bflink | --slug=superget | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v020.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await applyForProvider(conn, slug);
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
  console.log('\nMigration v020 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
