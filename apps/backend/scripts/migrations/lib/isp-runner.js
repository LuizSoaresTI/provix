const { getConnection } = require('./connection');
const {
  coreSchema,
  ispSchema,
  physicalSchema,
  loadSnapshot,
  objectPresent,
  objectLabel,
  loadRegistry,
  assertIdent,
} = require('./schema-presence');
const manifest = require('../manifest/objetos-esperados.json');

function manifestEntry(version) {
  const entry = manifest.versions[version];
  if (!entry) throw new Error(`manifesto sem ${version}`);
  return entry;
}

async function insertStatusIfMissing(conn, slug, version, status, errorMsg) {
  const core = coreSchema();
  const [existing] = await conn.query(
    `SELECT status FROM \`${core}\`.\`schema_migrations\` WHERE slug = ? AND version = ? LIMIT 1`,
    [slug, version],
  );
  if (!existing.length) {
    await conn.query(
      `INSERT INTO \`${core}\`.\`schema_migrations\` (slug, version, status, error_msg) VALUES (?, ?, ?, ?)`,
      [slug, version, status, errorMsg],
    );
    return;
  }
  if (existing[0].status === 'success') return;
  await conn.query(
    `UPDATE \`${core}\`.\`schema_migrations\` SET status = ?, error_msg = ?, applied_at = NOW()
     WHERE slug = ? AND version = ? AND status <> 'success'`,
    [status, errorMsg, slug, version],
  );
}

async function activeSlugs(conn) {
  const core = coreSchema();
  const [rows] = await conn.query(
    `SELECT slug FROM \`${core}\`.\`providers\` WHERE status IN ('active', 'trial') ORDER BY slug`,
  );
  return rows.map((row) => row.slug);
}

function usage(scriptPath) {
  const name = scriptPath.split('/').pop();
  console.log(`Uso: node ${name} --slug=<slug> | --all [--dry-run]`);
}

/**
 * Runner das migrations idempotentes.
 * --dry-run so le information_schema e imprime o SQL.
 * PROVIX_REPLICA=1 recusa qualquer escrita.
 */
async function runIspMigration({ version, description, scriptPath, apply }) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const runAll = args.includes('--all');
  const targetSlug = args.find((arg) => arg.startsWith('--slug='))?.split('=')[1];
  if (!runAll && !targetSlug) {
    usage(scriptPath);
    process.exit(1);
  }
  if (targetSlug) assertIdent(targetSlug, 'slug');
  const replica = process.env.PROVIX_REPLICA === '1';
  if (replica && !dryRun) {
    console.error('PROVIX_REPLICA=1 recusa escrita. Use --dry-run.');
    process.exit(2);
  }

  const entry = manifestEntry(version);
  const conn = await getConnection();
  if (replica) await conn.query('SET SESSION TRANSACTION READ ONLY');

  if (!dryRun && !replica) {
    const core = coreSchema();
    await conn.query(
      `INSERT IGNORE INTO \`${core}\`.\`schema_migration_versions\` (version, description, script_path, status)
       VALUES (?, ?, ?, 'testing')`,
      [version, description, scriptPath],
    );
  }

  const slugs = targetSlug ? [targetSlug] : await activeSlugs(conn);
  console.log(`${dryRun ? 'DRY ' : ''}${version} provedores=${slugs.join(',') || 'nenhum'}`);
  let errors = 0;
  const summary = [];

  for (const slug of slugs) {
    const schema = ispSchema(slug);
    try {
      const registry = await loadRegistry(conn);
      const registered = registry.get(`${slug}|${version}`) === 'success';
      const snapshot = await loadSnapshot(
        conn,
        [...new Set(entry.objects.map((check) => physicalSchema(check.scope, slug)))],
      );
      const missing = entry.objects.filter((check) => !objectPresent(snapshot, check, slug));
      if (!missing.length) {
        if (!registered) {
          if (dryRun) console.log(`DRY registro slug=${slug} version=${version}`);
          else await insertStatusIfMissing(conn, slug, version, 'success', null);
          summary.push(`${slug}=registro`);
        } else {
          console.log(`SKIP ${slug} objetos presentes`);
          summary.push(`${slug}=skip`);
        }
        continue;
      }
      const statements = [];
      const exec = async (sql) => {
        const flat = sql.replace(/\s+/g, ' ').trim();
        statements.push(flat);
        if (dryRun) console.log(`DRY SQL slug=${slug} ${flat}`);
        else await conn.query(sql);
      };
      await apply({ conn, slug, schema, exec, dryRun });
      if (!dryRun) {
        const again = await loadSnapshot(
          conn,
          [...new Set(entry.objects.map((check) => physicalSchema(check.scope, slug)))],
        );
        const still = entry.objects.filter((check) => !objectPresent(again, check, slug)).map(objectLabel);
        if (still.length) throw new Error(`objetos ausentes apos aplicar: ${still.join(',')}`);
        await insertStatusIfMissing(conn, slug, version, 'success', null);
      }
      console.log(`${dryRun ? 'DRY' : 'OK'} ${slug} comandos=${statements.length}`);
      summary.push(`${slug}=${dryRun ? 'dry' : 'aplicado'}:${statements.length}`);
    } catch (err) {
      errors += 1;
      console.error(`ERRO ${slug}: ${err.message}`);
      summary.push(`${slug}=erro`);
      if (!dryRun && !replica) {
        try {
          await insertStatusIfMissing(conn, slug, version, 'error', err.message);
        } catch (registerErr) {
          console.error(`ERRO registro ${slug}: ${registerErr.message}`);
        }
      }
    }
  }

  await conn.end();
  console.log(`resumo version=${version} ${summary.join(' ')} erros=${errors}`);
  if (errors) process.exit(1);
}

module.exports = { runIspMigration, manifestEntry };
