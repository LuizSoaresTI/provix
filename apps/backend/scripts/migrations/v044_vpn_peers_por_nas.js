/**
 * Provix — Migration v044
 * VPN por NAS — vpn_peers.nas_id + unique (provider_slug, nas_id)
 * Corrige sync que gravava o mesmo vpn_tunnel_ip em todos os NAS do provedor.
 *
 * USO:
 *   node scripts/migrations/v044_vpn_peers_por_nas.js --slug=bflink
 *   node scripts/migrations/v044_vpn_peers_por_nas.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v044';
const SCRIPT_PATH = 'scripts/migrations/v044_vpn_peers_por_nas.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

let coreApplied = false;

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

async function applyCore(conn) {
  if (coreApplied) return;
  console.log('\nAplicando v044 em: provix_core');

  if (!(await columnExists(conn, 'provix_core', 'vpn_peers', 'nas_id'))) {
    await conn.query(`
      ALTER TABLE \`provix_core\`.\`vpn_peers\`
        ADD COLUMN \`nas_id\` INT UNSIGNED NULL AFTER \`provider_slug\`
    `);
    console.log('  OK: vpn_peers.nas_id (ADD COLUMN)');
  } else {
    console.log('  SKIP: vpn_peers.nas_id ja existe');
  }

  // Backfill: vincula peer ao NAS que tem o mesmo tunnel_ip (menor id em empate)
  const [peers] = await conn.query(`
    SELECT id, provider_slug, tunnel_ip, nas_id
    FROM \`provix_core\`.\`vpn_peers\`
    WHERE nas_id IS NULL
  `);

  for (const peer of peers) {
    const schema = `provix_isp_${peer.provider_slug}`;
    const [nasRows] = await conn.query(
      `
      SELECT id FROM \`${schema}\`.\`nas\`
      WHERE vpn_tunnel_ip = ?
      ORDER BY id ASC
      LIMIT 1
    `,
      [peer.tunnel_ip],
    );

    let nasId = nasRows[0]?.id ?? null;

    if (!nasId) {
      const [fallback] = await conn.query(
        `
        SELECT id FROM \`${schema}\`.\`nas\`
        WHERE type = 'mikrotik_api' AND is_active = 1
        ORDER BY id ASC
        LIMIT 1
      `,
      );
      nasId = fallback[0]?.id ?? null;
    }

    if (!nasId) {
      console.log(
        `  WARN: peer ${peer.id} (${peer.provider_slug}) sem NAS para vincular — mantendo nas_id NULL`,
      );
      continue;
    }

    await conn.query(
      `UPDATE \`provix_core\`.\`vpn_peers\` SET nas_id = ? WHERE id = ?`,
      [nasId, peer.id],
    );
    console.log(
      `  OK: peer ${peer.id} (${peer.provider_slug}) → nas_id=${nasId} (tunnel ${peer.tunnel_ip})`,
    );

    // Remove tunnel IP duplicado dos demais NAS do provedor (mantem connection_type)
    const result = await conn.query(
      `
      UPDATE \`${schema}\`.\`nas\`
      SET vpn_tunnel_ip = NULL, updated_at = NOW()
      WHERE vpn_tunnel_ip = ? AND id <> ?
    `,
      [peer.tunnel_ip, nasId],
    );
    const cleared = result?.affectedRows ?? result?.[0]?.affectedRows ?? 0;
    if (cleared > 0) {
      console.log(
        `  OK: removido vpn_tunnel_ip duplicado de ${cleared} NAS em ${schema}`,
      );
    }
  }

  if (await indexExists(conn, 'provix_core', 'vpn_peers', 'uq_vpn_peers_provider_slug')) {
    await conn.query(`
      ALTER TABLE \`provix_core\`.\`vpn_peers\`
        DROP INDEX \`uq_vpn_peers_provider_slug\`
    `);
    console.log('  OK: drop uq_vpn_peers_provider_slug');
  }

  if (!(await indexExists(conn, 'provix_core', 'vpn_peers', 'uq_vpn_peers_provider_nas'))) {
    await conn.query(`
      ALTER TABLE \`provix_core\`.\`vpn_peers\`
        ADD UNIQUE KEY \`uq_vpn_peers_provider_nas\` (\`provider_slug\`, \`nas_id\`)
    `);
    console.log('  OK: uq_vpn_peers_provider_nas (provider_slug, nas_id)');
  } else {
    console.log('  SKIP: uq_vpn_peers_provider_nas ja existe');
  }

  coreApplied = true;
}

async function applyToSchema(conn, slug) {
  console.log(`\nAplicando v044 em: provix_isp_${slug}`);
  await applyCore(conn);
  console.log(`  v044 aplicada com sucesso para: ${slug}`);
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
      'VPN por NAS — vpn_peers.nas_id + unique (provider_slug, nas_id)',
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
    console.log('Uso: node v044_vpn_peers_por_nas.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v044.');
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
  console.log('\nMigration v044 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
