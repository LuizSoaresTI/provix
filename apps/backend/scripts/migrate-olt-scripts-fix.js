/**
 * Atualiza scripts de provisionamento/remocao nos templates OLT existentes.
 * Uso: cd apps/backend && node scripts/migrate-olt-scripts-fix.js
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const DEFAULT_PROVISION = `interface gpon 0/{slot}
ont add {port} sn-auth {serial_number} omci ont-lineprofile-id {lineprofile} ont-srvprofile-id {srvprofile} desc "{pppoe_login}"
quit
interface gpon 0/{slot}
ont port native-vlan {port} {ont_id} eth 1 vlan {vlan}
quit
service-port vlan {vlan} gpon 0/{slot}/{port} ont {ont_id} gemport 1 multi-service user-vlan {vlan} tag-transform translate`;

const DEFAULT_REMOVE = `display service-port port 0/{slot}/{port} ont {ont_id}
undo service-port {index}
interface gpon 0/{slot}
ont delete {port} {ont_id}
quit`;

function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) {
    throw new Error('DB_PASS nao definido — configure apps/backend/.env antes de rodar este script');
  }
  const env = Object.fromEntries(
    fs
      .readFileSync(envPath, 'utf8')
      .split('\n')
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i), l.slice(i + 1)];
      }),
  );
  if (!env.DB_PASS) {
    throw new Error('DB_PASS nao definido — configure apps/backend/.env antes de rodar este script');
  }
  return env;
}

async function run() {
  const env = loadEnv();
  const conn = await mysql.createConnection({
    host: env.DB_HOST || 'localhost',
    port: +(env.DB_PORT || 3306),
    user: env.DB_USER,
    password: env.DB_PASS,
    database: env.DB_NAME || 'provix_core',
  });

  const [providers] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );

  for (const p of providers) {
    const schema = `provix_isp_${p.slug}`;
    try {
      const [result] = await conn.query(
        `
        UPDATE \`${schema}\`.\`olt_templates\` SET
          script_provision = ?,
          script_remove = ?,
          updated_at = NOW()
        WHERE active = 1
      `,
        [DEFAULT_PROVISION, DEFAULT_REMOVE],
      );
      console.log(`OK: ${schema} — ${result.affectedRows} template(s) atualizado(s)`);
    } catch (err) {
      console.error(`ERRO: ${schema} — ${err.message}`);
    }
  }

  await conn.end();
  console.log('Migration olt-scripts-fix concluida!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
