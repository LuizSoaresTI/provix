/**
 * Auditoria Cobranca Interna — legado vs gateway_configs
 * Uso: node scripts/migrations/audit_internal_billing_providers.js [--backfill]
 */
const { getConnection } = require('./lib/connection');

const runBackfill = process.argv.includes('--backfill');

async function tableExists(conn, schema, table) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? LIMIT 1`,
    [schema, table],
  );
  return rows.length > 0;
}

async function columnExists(conn, schema, table, column) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [schema, table, column],
  );
  return rows.length > 0;
}

async function auditProvider(conn, slug, schema) {
  let legacyActive = 0;
  let novoActive = 0;

  if (await tableExists(conn, schema, 'internal_billing_config')) {
    const [rows] = await conn.query(
      `SELECT COUNT(*) AS c FROM \`${schema}\`.\`internal_billing_config\` WHERE active = 1`,
    );
    legacyActive = Number(rows[0].c);
  }

  if (await tableExists(conn, schema, 'gateway_configs')) {
    const [rows] = await conn.query(
      `SELECT COUNT(*) AS c FROM \`${schema}\`.\`gateway_configs\` WHERE gateway = 'internal' AND active = 1`,
    );
    novoActive = Number(rows[0].c);
  }

  let category;
  if (novoActive > 0) category = 'OK_NOVO';
  else if (legacyActive > 0) category = 'SO_LEGADO';
  else category = 'NENHUM';

  return { slug, schema, legacyActive, novoActive, category };
}

async function backfillLegacy(conn, slug, schema) {
  const [legacyRows] = await conn.query(
    `SELECT id, pix_key, pix_key_type, merchant_name, merchant_city, fine_percent, daily_interest_percent, active
     FROM \`${schema}\`.\`internal_billing_config\`
     WHERE active = 1
     ORDER BY id DESC
     LIMIT 1`,
  );
  if (!legacyRows.length) return null;

  const [existing] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`gateway_configs\` WHERE gateway = 'internal'`,
  );
  if (Number(existing[0].c) > 0) return null;

  const row = legacyRows[0];
  const hasApelido = await columnExists(conn, schema, 'gateway_configs', 'apelido');
  const hasFine = await columnExists(conn, schema, 'gateway_configs', 'fine_percent');
  const hasDaily = await columnExists(conn, schema, 'gateway_configs', 'daily_interest_percent');

  const cols = ['gateway', 'sandbox', 'client_id', 'client_secret', 'pix_key', 'active', 'is_default'];
  const vals = ['internal', 0, 'internal', 'internal', row.pix_key, row.active ? 1 : 0, 1];

  if (hasApelido) {
    cols.push('apelido');
    vals.push(row.merchant_name || 'Cobranca Interna');
  }
  if (hasFine) {
    cols.push('fine_percent');
    vals.push(row.fine_percent ?? 2.0);
  }
  if (hasDaily) {
    cols.push('daily_interest_percent');
    vals.push(row.daily_interest_percent ?? 0.033);
  }

  const placeholders = cols.map(() => '?').join(', ');
  const result = await conn.query(
    `INSERT INTO \`${schema}\`.\`gateway_configs\` (${cols.map((c) => `\`${c}\``).join(', ')})
     VALUES (${placeholders})`,
    vals,
  );

  return { slug, schema, insertId: result[0].insertId, legacyId: row.id };
}

async function main() {
  const conn = await getConnection();
  try {
    const [providers] = await conn.query(
      `SELECT slug, db_schema FROM provix_core.providers WHERE status IN ('active', 'trial') ORDER BY slug`,
    );

    const results = [];
    for (const p of providers) {
      results.push(await auditProvider(conn, p.slug, p.db_schema));
    }

    console.log('\n=== AUDITORIA COBRANCA INTERNA ===\n');
    console.log('slug\tlegacy_active\tgateway_internal_active\tcategoria');
    for (const r of results) {
      console.log(`${r.slug}\t${r.legacyActive}\t${r.novoActive}\t${r.category}`);
    }

    const soLegado = results.filter((r) => r.category === 'SO_LEGADO');
    const backfilled = [];

    if (runBackfill && soLegado.length) {
      console.log('\n=== BACKFILL SO_LEGADO ===\n');
      for (const r of soLegado) {
        const bf = await backfillLegacy(conn, r.slug, r.schema);
        if (bf) {
          backfilled.push(bf);
          console.log(`OK backfill ${bf.slug} -> gateway_configs.id=${bf.insertId} (legacy id=${bf.legacyId})`);
        }
      }
    } else if (soLegado.length) {
      console.log('\nProvedores SO_LEGADO (rodar com --backfill para migrar):');
      soLegado.forEach((r) => console.log(`  - ${r.slug}`));
    }

    if (runBackfill) {
      console.log('\n=== AUDITORIA POS-BACKFILL ===\n');
      for (const p of providers) {
        const r = await auditProvider(conn, p.slug, p.db_schema);
        console.log(`${r.slug}\t${r.legacyActive}\t${r.novoActive}\t${r.category}`);
      }
    }

    const ambiguous = results.filter(
      (r) => r.category !== 'OK_NOVO' && r.category !== 'SO_LEGADO' && r.category !== 'NENHUM',
    );
    if (ambiguous.length) {
      console.error('ESTADO AMBIGUO:', ambiguous);
      process.exit(1);
    }

    if (runBackfill) {
      const post = [];
      for (const p of providers) {
        post.push(await auditProvider(conn, p.slug, p.db_schema));
      }
      const stillLegacy = post.filter((r) => r.category === 'SO_LEGADO');
      if (stillLegacy.length) {
        console.error('Ainda SO_LEGADO apos backfill:', stillLegacy.map((r) => r.slug));
        process.exit(1);
      }
      console.log('\nConfirmado: nenhum provedor permanece SO_LEGADO.');
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
