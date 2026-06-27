/**
 * Provix — Migration v019
 * VPN — coluna private_key_encrypted em vpn_peers (chave privada do Mikrotik, criptografada)
 *
 * USO:
 *   node scripts/migrations/v019_vpn_peer_private_key.js --slug=bflink
 *   node scripts/migrations/v019_vpn_peer_private_key.js --slug=superget
 *   node scripts/migrations/v019_vpn_peer_private_key.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v019';
const SCRIPT_PATH = 'scripts/migrations/v019_vpn_peer_private_key.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

let coreApplied = false;

async function applyCore(conn) {
  if (coreApplied) return;
  console.log('\nAplicando v019 em: provix_core');

  await conn.query(`
    ALTER TABLE \`provix_core\`.\`vpn_peers\`
      ADD COLUMN IF NOT EXISTS \`private_key_encrypted\` VARCHAR(500) NULL
        COMMENT 'Chave privada WireGuard do peer (Mikrotik), criptografada'
      AFTER \`public_key\`
  `);
  console.log('  OK: vpn_peers.private_key_encrypted');

  coreApplied = true;
}

async function applyForProvider(conn, slug) {
  await applyCore(conn);
  console.log(`  Registrando v019 para provedor: ${slug}`);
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
      'VPN — private_key_encrypted em vpn_peers para script RouterOS',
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
    console.log('Uso: node v019_vpn_peer_private_key.js --slug=bflink | --slug=superget | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v019.');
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
  console.log('\nMigration v019 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
