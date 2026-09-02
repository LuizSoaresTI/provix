/**
 * Provix — Migration v072
 * provix_core.mac_oui_vendors — tabela GLOBAL de fabricantes por OUI IEEE
 * (MA-L 24 bits, MA-M 28 bits, MA-S 36 bits). Dado de referencia igual
 * para todos os provedores. Nao altera schemas isp_*.
 *
 * Fonte dos dados: registro oficial IEEE (https://standards-oui.ieee.org/),
 * baixado em 2026-09-02:
 *   - MA-L: https://standards-oui.ieee.org/oui/oui.csv (40049)
 *   - MA-M: https://standards-oui.ieee.org/oui28/mam.csv (6573)
 *   - MA-S: https://standards-oui.ieee.org/oui36/oui36.csv (7165)
 * Seed: scripts/migrations/data/mac_oui_vendors.tsv (53784 prefixos unicos).
 *
 * USO:
 *   node scripts/migrations/v072_mac_oui_vendors.js --slug=bflink
 *   node scripts/migrations/v072_mac_oui_vendors.js --all
 *
 * ALTER e em provix_core. O --slug=bflink registra sucesso no gate de
 * homologacao (releaseVersion exige bflink). Nao aplicar --all em
 * producao sem autorizacao.
 */
const fs = require('fs');
const path = require('path');
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v072';
const SCRIPT_PATH = 'scripts/migrations/v072_mac_oui_vendors.js';
const TSV_REL = path.join(__dirname, 'data', 'mac_oui_vendors.tsv');
const BATCH_SIZE = 400;

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

function loadTsvRows() {
  if (!fs.existsSync(TSV_REL)) {
    throw new Error(`Seed TSV nao encontrado: ${TSV_REL}`);
  }
  const text = fs.readFileSync(TSV_REL, 'utf8');
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    const tab1 = line.indexOf('\t');
    const tab2 = line.indexOf('\t', tab1 + 1);
    if (tab1 < 0 || tab2 < 0) continue;
    const ouiPrefix = line.slice(0, tab1).trim().toUpperCase();
    const prefixLen = Number(line.slice(tab1 + 1, tab2).trim());
    const vendor = line.slice(tab2 + 1).trim();
    if (!/^[0-9A-F]{6,9}$/.test(ouiPrefix)) continue;
    if (![24, 28, 36].includes(prefixLen) || !vendor) continue;
    rows.push([ouiPrefix, prefixLen, vendor.slice(0, 255)]);
  }
  return rows;
}

async function applyCore(conn) {
  console.log('\nAplicando v072 em: provix_core.mac_oui_vendors');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`provix_core\`.\`mac_oui_vendors\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`oui_prefix\` VARCHAR(9) NOT NULL COMMENT 'Prefixo hex sem separador, maiusculo (6=MA-L, 7=MA-M, 9=MA-S)',
      \`prefix_len\` TINYINT UNSIGNED NOT NULL COMMENT 'Bits do prefixo: 24, 28 ou 36',
      \`vendor\` VARCHAR(255) NOT NULL COMMENT 'Organization Name do registro IEEE',
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_oui_prefix\` (\`oui_prefix\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('  OK: CREATE TABLE IF NOT EXISTS mac_oui_vendors');

  const seedRows = loadTsvRows();
  const [[{ n }]] = await conn.query(
    'SELECT COUNT(*) AS n FROM `provix_core`.`mac_oui_vendors`',
  );
  const current = Number(n) || 0;

  if (current >= seedRows.length) {
    console.log(`  SKIP: import (${current} registros ja presentes)`);
    return;
  }

  console.log(`  Importando ${seedRows.length} prefixos IEEE (ja existiam ${current})...`);
  let inserted = 0;
  for (let i = 0; i < seedRows.length; i += BATCH_SIZE) {
    const batch = seedRows.slice(i, i + BATCH_SIZE);
    const placeholders = batch.map(() => '(?, ?, ?)').join(', ');
    const params = batch.flat();
    const [result] = await conn.query(
      `INSERT IGNORE INTO \`provix_core\`.\`mac_oui_vendors\`
        (\`oui_prefix\`, \`prefix_len\`, \`vendor\`)
       VALUES ${placeholders}`,
      params,
    );
    inserted += result?.affectedRows || 0;
  }
  const [[{ total }]] = await conn.query(
    'SELECT COUNT(*) AS total FROM `provix_core`.`mac_oui_vendors`',
  );
  console.log(`  OK: import concluido (affected ${inserted}, total ${total})`);
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v072_mac_oui_vendors.js --slug=bflink | --all');
    process.exit(1);
  }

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
      'provix_core.mac_oui_vendors — fabricantes por OUI IEEE (MA-L/MA-M/MA-S)',
      SCRIPT_PATH,
    ],
  );

  let slugs = [];
  if (targetSlug) {
    slugs = [targetSlug];
  } else {
    slugs = await getActiveSlugs(conn);
  }

  console.log(`Provedores (registro): ${slugs.join(', ') || '(nenhum)'}`);

  try {
    await applyCore(conn);
  } catch (err) {
    console.error(`ERRO: ${err.message}`);
    for (const slug of slugs) {
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
    }
    await conn.end();
    process.exit(1);
  }

  for (const slug of slugs) {
    await conn.query(
      `
      INSERT INTO provix_core.schema_migrations (slug, version, status)
      VALUES (?, ?, 'success')
      ON DUPLICATE KEY UPDATE status = 'success', error_msg = NULL, applied_at = NOW()
    `,
      [slug, VERSION],
    );
    console.log(`OK: ${slug} (registrado)`);
  }

  await conn.end();
  console.log(`\nMigration ${VERSION} concluida!`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
