/**
 * Provix — Migration v003 — Modulo Relatorios
 * USO:
 *   node scripts/migrations/v003_modulo_relatorios.js --slug=bflink
 *   node scripts/migrations/v003_modulo_relatorios.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v003';
const SCRIPT_PATH = 'scripts/migrations/v003_modulo_relatorios.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`Aplicando v003 em: ${schema}`);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`pppoe_auth_logs\` (
      \`id\`               INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`nas_id\`           INT UNSIGNED NULL,
      \`nas_name\`         VARCHAR(100) NULL,
      \`username\`         VARCHAR(100) NOT NULL,
      \`client_name\`      VARCHAR(150) NULL,
      \`event_type\`       ENUM('login','logout','failed') NOT NULL,
      \`ip_address\`       VARCHAR(45) NULL,
      \`ipv6_prefix\`      VARCHAR(80) NULL,
      \`ipv6_pd\`          VARCHAR(80) NULL,
      \`caller_id\`        VARCHAR(50) NULL,
      \`failure_reason\`   VARCHAR(255) NULL,
      \`session_id\`       VARCHAR(100) NULL,
      \`duration_seconds\` INT UNSIGNED NULL,
      \`bytes_in\`         BIGINT UNSIGNED NULL DEFAULT 0,
      \`bytes_out\`        BIGINT UNSIGNED NULL DEFAULT 0,
      \`event_at\`         DATETIME NOT NULL,
      \`created_at\`       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_username\` (\`username\`),
      KEY \`idx_event_at\` (\`event_at\`),
      KEY \`idx_nas_id\` (\`nas_id\`),
      KEY \`idx_event_type\` (\`event_type\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`saved_reports\` (
      \`id\`            INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`type\`          VARCHAR(100) NOT NULL,
      \`title\`         VARCHAR(255) NOT NULL,
      \`filters\`       JSON NOT NULL,
      \`total_records\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`generated_by\`  INT UNSIGNED NULL,
      \`generated_at\`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_type\` (\`type\`),
      KEY \`idx_generated_at\` (\`generated_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  console.log(`  OK: ${schema}`);
}

async function run() {
  const conn = await getConnection();

  await conn.query(`
    INSERT IGNORE INTO provix_core.schema_migration_versions
      (version, description, script_path, status)
    VALUES (?, 'Modulo Relatorios — tabelas pppoe_auth_logs e saved_reports', ?, 'testing')
  `, [VERSION, SCRIPT_PATH]);

  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const [providers] = await conn.query(`
      SELECT p.slug FROM provix_core.providers p
      WHERE p.status IN ('active', 'trial')
        AND NOT EXISTS (
          SELECT 1 FROM provix_core.schema_migrations sm
          WHERE sm.slug COLLATE utf8mb4_unicode_ci = p.slug AND sm.version = ? AND sm.status = 'success'
        )
    `, [VERSION]);
    slugs = providers.map((p) => p.slug);
  } else {
    console.log('Uso: node v003_modulo_relatorios.js --slug=bflink | --all');
    await conn.end();
    return;
  }

  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v003.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await applyToSchema(conn, slug);
      await conn.query(`
        INSERT INTO provix_core.schema_migrations (slug, version, status)
        VALUES (?, ?, 'success')
        ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
      `, [slug, VERSION]);
    } catch (err) {
      await conn.query(`
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `, [slug, VERSION, err.message]);
      console.error(`ERRO: ${slug} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('\nMigration v003 concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
