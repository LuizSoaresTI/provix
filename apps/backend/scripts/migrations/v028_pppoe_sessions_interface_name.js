/**
 * Provix — Migration v028
 * pppoe_sessions.interface_name — interface PPPoE do Mikrotik (ex: <pppoe-login>)
 *
 * USO:
 *   node scripts/migrations/v028_pppoe_sessions_interface_name.js --slug=bflink
 *   node scripts/migrations/v028_pppoe_sessions_interface_name.js --slug=superget
 *   node scripts/migrations/v028_pppoe_sessions_interface_name.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v028';
const SCRIPT_PATH = 'scripts/migrations/v028_pppoe_sessions_interface_name.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v028 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`pppoe_sessions\`
      ADD COLUMN IF NOT EXISTS \`interface_name\` VARCHAR(100) NULL
        COMMENT 'Interface PPPoE no Mikrotik (ex: <pppoe-login>)'
      AFTER \`interface\`
  `);
  console.log('  OK: pppoe_sessions.interface_name');
}

async function main() {
  const conn = await getConnection();
  try {
    if (runAll) {
      const [providers] = await conn.query(
        `SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')`,
      );
      for (const p of providers) {
        await applyToSchema(conn, p.slug);
      }
    } else if (targetSlug) {
      await applyToSchema(conn, targetSlug);
    } else {
      console.error('Informe --slug=... ou --all');
      process.exit(1);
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
