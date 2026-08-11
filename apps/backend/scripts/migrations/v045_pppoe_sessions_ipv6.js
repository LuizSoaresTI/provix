/**
 * Provix — Migration v045
 * pppoe_sessions.ipv6_prefix / ipv6_pd — IPv6 Prefix e IPv6 PD da sessao Mikrotik
 *
 * USO:
 *   node scripts/migrations/v045_pppoe_sessions_ipv6.js --slug=bflink
 *   node scripts/migrations/v045_pppoe_sessions_ipv6.js --slug=hi-digital
 *   node scripts/migrations/v045_pppoe_sessions_ipv6.js --all
 */
const { getConnection } = require('./lib/connection');

const VERSION = 'v045';
const SCRIPT_PATH = 'scripts/migrations/v045_pppoe_sessions_ipv6.js';

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function applyToSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando v045 em: ${schema}`);

  await conn.query(`
    ALTER TABLE \`${schema}\`.\`pppoe_sessions\`
      ADD COLUMN IF NOT EXISTS \`ipv6_prefix\` VARCHAR(80) NULL
        COMMENT 'IPv6 Prefix (framed/WAN) da sessao PPPoE'
      AFTER \`ip_address\`
  `);
  await conn.query(`
    ALTER TABLE \`${schema}\`.\`pppoe_sessions\`
      ADD COLUMN IF NOT EXISTS \`ipv6_pd\` VARCHAR(80) NULL
        COMMENT 'IPv6 PD (Prefix Delegation via DHCPv6)'
      AFTER \`ipv6_prefix\`
  `);
  console.log('  OK: pppoe_sessions.ipv6_prefix / ipv6_pd');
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
    console.log(`\n${VERSION} concluida (${SCRIPT_PATH}).`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
