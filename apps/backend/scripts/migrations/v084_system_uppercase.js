/**
 * Provix — Migration v084
 * Padroniza em MAIUSCULO os textos livres do sistema (nomes, enderecos,
 * descricoes, observacoes). Nao altera e-mail, senha, login, CPF, telefone,
 * CEP, MAC, IP, HTML, PDF, enums nem credenciais PPPoE.
 *
 * USO:
 *   node scripts/migrations/v084_system_uppercase.js --slug=superget
 *   node scripts/migrations/v084_system_uppercase.js --all
 */
const { getConnection } = require('./lib/connection');
const { ensureControlTables } = require('./lib/control-tables');

const VERSION = 'v084';
const SCRIPT_PATH = 'scripts/migrations/v084_system_uppercase.js';

const SKIP_COL_RE =
  /(email|password|login|username|pppoe|cpf|cnpj|phone|whatsapp|zip|cep|mac|serial|token|secret|api_key|url|host|ip_address|mac_address|interface_name|ipv?[46]?$|slug|status|type|role|gateway|method|html|pdf|qrcode|payload|script|txid|barcode|ibge|hash|key$)/i;

const HUMAN_COL_RE =
  /(^|_)(name|nome|description|descricao|notes?|observacao|observacoes|street|rua|neighborhood|bairro|city|cidade|complement|complemento|address|endereco|supplier|fornecedor|job_title|cargo|title|titulo|company|empresa|trade_name|razao_social|fantasia|message|mensagem|motivo|reason|subject|assunto|comment|comentario|label|full_name|client_name|user_name|paid_by|cancelled_by|os_default_note|footer_message|boleto_address|location|local|product|produto|unit)s?$/i;

const SKIP_TABLE_RE = /^(schema_|rad|sessions|tokens|logs_raw)/i;

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

function isHumanColumn(name) {
  if (SKIP_COL_RE.test(name)) return false;
  return HUMAN_COL_RE.test(name);
}

async function getActiveSlugs(conn) {
  const [rows] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );
  return rows.map((r) => r.slug);
}

async function apply(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nAplicando ${VERSION} em: ${schema}`);

  const [columns] = await conn.query(
    `
    SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name, DATA_TYPE AS data_type, COLUMN_TYPE AS column_type
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ?
      AND DATA_TYPE IN ('varchar', 'char', 'text', 'tinytext')
      AND COLUMN_TYPE NOT LIKE 'enum(%'
    ORDER BY TABLE_NAME, COLUMN_NAME
    `,
    [schema],
  );

  const byTable = new Map();
  for (const col of columns) {
    if (SKIP_TABLE_RE.test(col.table_name)) continue;
    if (!isHumanColumn(col.column_name)) continue;
    if (!byTable.has(col.table_name)) byTable.set(col.table_name, []);
    byTable.get(col.table_name).push(col.column_name);
  }

  if (!byTable.size) {
    console.log('  SKIP: nenhuma coluna textual livre');
    return;
  }

  for (const [table, cols] of byTable.entries()) {
    const [hasUpdatedAt] = await conn.query(
      `
      SELECT COLUMN_NAME AS name
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = 'updated_at'
      `,
      [schema, table],
    );
    const sets = cols.map((c) => `\`${c}\` = UPPER(\`${c}\`)`);
    if (hasUpdatedAt.length) sets.push('`updated_at` = `updated_at`');
    const where = cols.map((c) => `BINARY \`${c}\` <> BINARY UPPER(\`${c}\`)`).join(' OR ');
    const [result] = await conn.query(
      `UPDATE \`${schema}\`.\`${table}\` SET ${sets.join(', ')} WHERE ${where}`,
    );
    console.log(`  OK: ${table} (${cols.join(', ')}) — ${result.affectedRows} registro(s)`);
  }
}

async function run() {
  if (!runAll && !targetSlug) {
    console.log('Uso: node v084_system_uppercase.js --slug=superget | --all');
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
    [VERSION, 'textos livres do sistema em MAIUSCULO', SCRIPT_PATH],
  );

  const slugs = targetSlug ? [targetSlug] : await getActiveSlugs(conn);
  if (!slugs.length) {
    console.log('Nenhum provedor pendente para v084.');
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
