/**
 * Reaplica profile `suspenso` e derruba sessao com IP de navegacao
 * para contratos ja suspensos no banco.
 *
 * Uso:
 *   node scripts/enforce-suspended-mikrotik.js --slug=superget
 *   node scripts/enforce-suspended-mikrotik.js --all
 */
const mysql = require('mysql2/promise');
const crypto = require('crypto');
try {
  require('../dist/isp/nas/mikrotik-routeros-patch');
} catch {
  require('/app/dist/isp/nas/mikrotik-routeros-patch');
}
const { RouterOSAPI } = require('node-routeros');

const SUSPENSO = 'suspenso';
const POOL = 'bloqueio';

function decryptPassword(encrypted) {
  const [ivHex, encryptedHex] = String(encrypted || '').split(':');
  if (!ivHex || !encryptedHex) throw new Error('senha NAS sem formato iv:cipher');
  const key = crypto.scryptSync(process.env.JWT_SECRET || 'default', 'provix-nas', 32);
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([decipher.update(Buffer.from(encryptedHex, 'hex')), decipher.final()]).toString();
}

function isBlockingIp(ip) {
  const m = String(ip || '')
    .trim()
    .match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  return Number(m[1]) === 10 && Number(m[2]) === 24 && Number(m[3]) >= 0 && Number(m[3]) <= 3;
}

function resolveHost(nas) {
  if (String(nas.connection_type || 'direct') === 'vpn') {
    return String(nas.vpn_tunnel_ip || '').trim() || null;
  }
  return String(nas.host || '').trim() || null;
}

async function writeAll(api, path, extra = []) {
  const raw = await api.write(path, extra);
  return Array.isArray(raw) ? raw : [];
}

async function findByName(api, path, name) {
  const rows = await writeAll(api, path, [`?name=${name}`]);
  if (rows[0]) return rows[0];
  const all = await writeAll(api, path);
  const target = name.toLowerCase();
  return all.find((row) => String(row.name || '').toLowerCase() === target) || null;
}

async function findSecret(api, login) {
  const rows = await writeAll(api, '/ppp/secret/print', [`?name=${login}`]);
  return rows[0] || null;
}

async function findSession(api, login) {
  const rows = await writeAll(api, '/ppp/active/print', [`?name=${login}`]);
  return rows[0] || null;
}

async function ensureBlockSetup(api) {
  let pool = await findByName(api, '/ip/pool/print', POOL);
  if (!pool) {
    await api.write('/ip/pool/add', [
      `=name=${POOL}`,
      '=ranges=10.24.0.2-10.24.3.254',
      '=comment=Pool de bloqueio - gerado pelo Provix',
    ]);
    pool = await findByName(api, '/ip/pool/print', POOL);
  }
  const poolName = String(pool?.name || POOL);
  let profile = await findByName(api, '/ppp/profile/print', SUSPENSO);
  if (!profile) {
    await api.write('/ppp/profile/add', [
      `=name=${SUSPENSO}`,
      '=local-address=10.24.0.1',
      `=remote-address=${poolName}`,
      '=rate-limit=512k/512k',
      '=comment=Perfil de suspensao - gerado pelo Provix',
    ]);
    return poolName;
  }
  const remote = String(profile['remote-address'] || '').trim();
  if (remote !== poolName) {
    await api.write('/ppp/profile/set', [
      `=.id=${profile['.id']}`,
      `=remote-address=${poolName}`,
      '=local-address=10.24.0.1',
    ]);
  }
  return poolName;
}

async function remediateNas(conn, slug, nas) {
  const schema = `provix_isp_${slug}`;
  const host = resolveHost(nas);
  if (!host) {
    console.log(`SKIP ${slug} nas=${nas.id} sem host/VPN`);
    return { changed: 0, dropped: 0, missing: 0, errors: 0 };
  }
  if (!nas.password_encrypted) {
    console.log(`SKIP ${slug} nas=${nas.id} sem senha API`);
    return { changed: 0, dropped: 0, missing: 0, errors: 0 };
  }

  const [contracts] = await conn.query(
    `
    SELECT id, pppoe_username, pppoe_password
    FROM \`${schema}\`.\`contracts\`
    WHERE nas_id = ?
      AND status = 'suspended'
      AND pppoe_username IS NOT NULL
      AND TRIM(pppoe_username) != ''
    `,
    [nas.id],
  );
  if (!contracts.length) {
    console.log(`OK ${slug} nas=${nas.id} host=${host} sem contratos suspensos`);
    return { changed: 0, dropped: 0, missing: 0, errors: 0 };
  }

  const password = decryptPassword(nas.password_encrypted);
  const api = new RouterOSAPI({
    host,
    port: Number(nas.port || 8728),
    user: nas.username,
    password,
    timeout: 20,
  });
  const stats = { changed: 0, dropped: 0, missing: 0, errors: 0 };
  try {
    await api.connect();
    await ensureBlockSetup(api);
    for (const row of contracts) {
      const login = String(row.pppoe_username).trim();
      try {
        let secret = await findSecret(api, login);
        if (!secret) {
          const pwd = String(row.pppoe_password || '');
          if (!pwd) {
            stats.missing += 1;
            console.log(`MISSING ${slug} contrato=${row.id} login=${login} sem senha`);
            continue;
          }
          await api.write('/ppp/secret/add', [
            `=name=${login}`,
            `=password=${pwd}`,
            `=profile=${SUSPENSO}`,
            '=service=pppoe',
            '=disabled=no',
          ]);
          secret = await findSecret(api, login);
          stats.changed += 1;
          console.log(`CREATED ${slug} contrato=${row.id} login=${login} profile=${SUSPENSO}`);
          if (!secret) {
            stats.missing += 1;
            console.log(`MISSING ${slug} contrato=${row.id} login=${login} apos criar`);
            continue;
          }
        }
        const current = String(secret.profile || '').trim();
        let changed = false;
        if (current !== SUSPENSO) {
          await api.write('/ppp/secret/set', [`=.id=${secret['.id']}`, `=profile=${SUSPENSO}`]);
          changed = true;
          stats.changed += 1;
        }
        const session = await findSession(api, login);
        const sessionIp = String(session?.address || '').trim();
        if (session && (changed || !isBlockingIp(sessionIp))) {
          await api.write('/ppp/active/remove', [`=.id=${session['.id']}`]);
          stats.dropped += 1;
          console.log(
            `DROP ${slug} contrato=${row.id} login=${login} profile=${current || '-'} ip=${sessionIp || 'vazio'}`,
          );
        } else if (changed) {
          console.log(`PROFILE ${slug} contrato=${row.id} login=${login} ${current} -> ${SUSPENSO}`);
        }
      } catch (err) {
        stats.errors += 1;
        console.log(`ERR ${slug} contrato=${row.id} login=${login} ${err.message || err}`);
      }
    }
  } finally {
    try {
      api.close();
    } catch {
      /* ignore */
    }
  }
  console.log(
    `DONE ${slug} nas=${nas.id} host=${host} contratos=${contracts.length}` +
      ` changed=${stats.changed} dropped=${stats.dropped} missing=${stats.missing} errors=${stats.errors}`,
  );
  return stats;
}

async function main() {
  const args = process.argv.slice(2);
  const all = args.includes('--all');
  const slugArg = args.find((a) => a.startsWith('--slug='));
  const onlySlug = slugArg ? slugArg.slice('--slug='.length) : '';
  if (!all && !onlySlug) {
    throw new Error('Informe --slug=superget ou --all');
  }

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
  });

  const [providers] = await conn.query(
    `SELECT slug FROM provix_core.providers WHERE status IN ('active','trial') ORDER BY slug`,
  );
  const slugs = providers
    .map((p) => String(p.slug))
    .filter((slug) => all || slug === onlySlug);

  const total = { changed: 0, dropped: 0, missing: 0, errors: 0 };
  for (const slug of slugs) {
    const schema = `provix_isp_${slug}`;
    const [nasList] = await conn.query(
      `
      SELECT id, name, host, port, username, password_encrypted, connection_type, vpn_tunnel_ip
      FROM \`${schema}\`.\`nas\`
      WHERE is_active = 1 AND type = 'mikrotik_api'
      `,
    );
    for (const nas of nasList) {
      const stats = await remediateNas(conn, slug, nas);
      total.changed += stats.changed;
      total.dropped += stats.dropped;
      total.missing += stats.missing;
      total.errors += stats.errors;
    }
  }
  console.log(
    `TOTAL changed=${total.changed} dropped=${total.dropped} missing=${total.missing} errors=${total.errors}`,
  );
  await conn.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
