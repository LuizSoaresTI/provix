/**
 * Provix — Migration v081
 * Padroniza em MAIUSCULO os textos do cadastro de clientes (nome, endereco, observacoes)
 * e o endereco de instalacao dos contratos.
 * Nao altera email, CPF/CNPJ, telefones, CEP, credenciais PPPoE nem updated_at.
 *
 * USO:
 *   node scripts/migrations/v081_clients_uppercase.js --slug=superget
 *   node scripts/migrations/v081_clients_uppercase.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v081';
const SCRIPT_PATH = 'scripts/migrations/v081_clients_uppercase.js';

const TARGETS = {
  clients: [
    'name',
    'address_street',
    'address_number',
    'address_complement',
    'address_neighborhood',
    'address_city',
    'address_state',
    'notes',
  ],
  contracts: [
    'install_address_street',
    'install_address_number',
    'install_address_complement',
    'install_address_neighborhood',
    'install_address_city',
    'install_address_state',
  ],
};

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function existingColumns(conn, schema, table, columns) {
  const [rows] = await conn.query(
    `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME IN (?)`,
    [schema, table, columns],
  );
  const found = new Set(rows.map((r) => r.name));
  return columns.filter((c) => found.has(c));
}

async function uppercaseTable(conn, schema, table, columns) {
  const cols = await existingColumns(conn, schema, table, columns);
  if (!cols.length) {
    console.log(`  SKIP: ${table} (colunas inexistentes)`);
    return;
  }
  const [hasUpdatedAt] = await existingColumns(conn, schema, table, ['updated_at']);
  const sets = cols.map((c) => `\`${c}\` = UPPER(\`${c}\`)`);
  if (hasUpdatedAt) sets.push('`updated_at` = `updated_at`');
  const where = cols.map((c) => `BINARY \`${c}\` <> BINARY UPPER(\`${c}\`)`).join(' OR ');
  const [result] = await conn.query(
    `UPDATE \`${schema}\`.\`${table}\` SET ${sets.join(', ')} WHERE ${where}`,
  );
  console.log(`  OK: ${table} — ${result.affectedRows} registro(s) convertido(s)`);
}

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}`);
  for (const [table, columns] of Object.entries(TARGETS)) {
    await uppercaseTable(conn, schema, table, columns);
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v081_clients_uppercase.js --slug=superget | --all');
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
    [VERSION, 'clients/contracts — textos de cadastro em MAIUSCULO', SCRIPT_PATH],
  );

  const slugs = targetSlug ? [targetSlug] : await getActiveSlugs(conn);
  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v081.');
    await conn.end();
    return;
  }

  console.log(`Provedores: ${slugs.join(', ')}`);

  for (const slug of slugs) {
    try {
      await apply(conn, slug);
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
      console.error(`ERRO ${slug}: ${err.message}`);
      await conn.query(
        `
        INSERT INTO provix_core.schema_migrations (slug, version, status, error_msg)
        VALUES (?, ?, 'error', ?)
        ON DUPLICATE KEY UPDATE status = 'error', error_msg = VALUES(error_msg), applied_at = NOW()
      `,
        [slug, VERSION, err.message],
      );
      await conn.end();
      process.exit(1);
    }
  }

  await conn.end();
  console.log(`\nMigration ${VERSION} concluida!`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
