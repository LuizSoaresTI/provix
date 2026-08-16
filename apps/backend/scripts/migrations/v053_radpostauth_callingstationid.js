/**
 * Provix — Migration v053
 * provix_radius.radpostauth: ADD COLUMN callingstationid (MAC da tentativa).
 *
 * Motivo: Logs RADIUS no Provix precisam exibir MAC (Calling-Station-Id)
 * junto com senha tentada e Access-Accept/Reject.
 *
 * USO:
 *   node scripts/migrations/v053_radpostauth_callingstationid.js --all
 *   node scripts/migrations/v053_radpostauth_callingstationid.js --slug=bflink
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v053';
const SCRIPT_PATH = 'scripts/migrations/v053_radpostauth_callingstationid.js';
const SCHEMA = 'provix_radius';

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

async function apply(conn) {
  console.log(`\nAplicando ${VERSION} em: ${SCHEMA}`);

  const exists = await columnExists(conn, SCHEMA, 'radpostauth', 'callingstationid');
  if (exists) {
    console.log('  SKIP: callingstationid ja existe');
    return;
  }

  await conn.query(`
    ALTER TABLE \`${SCHEMA}\`.\`radpostauth\`
      ADD COLUMN \`callingstationid\` VARCHAR(64) NULL
        COMMENT 'Calling-Station-Id da tentativa (MAC)'
        AFTER \`reply\`
  `);
  console.log('  OK: ADD COLUMN callingstationid');
}

async function main() {
  if (!runAll && !targetSlug) {
    console.error('Informe --all ou --slug=...');
    process.exit(1);
  }

  const conn = await getConnection();
  try {
    await apply(conn);

    // Schema compartilhado — slug so para auditoria/compatibilidade CLI
    if (targetSlug) {
      console.log(`  (slug informado: ${targetSlug} — schema RADIUS e compartilhado)`);
    }

    console.log(`\n${VERSION} concluida.`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
