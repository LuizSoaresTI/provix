#!/usr/bin/env node
/**
 * Corrige gateway/gateway_charge_id de faturas ja importadas via MK-Auth.
 * Uso:
 *   node scripts/mkauth-import/fix-imported-gateway.js \
 *     --slug=mkauth-import-test \
 *     --dir=/tmp/mkauth-import/.../sql
 */
const { parseAll } = require('./parser');
const { resolveExtractionRoot } = require('./parser');
const {
  buildBoletoIndex,
  resolveProviderGateway,
  resolveInvoiceGateway,
  resolveGatewayChargeId,
} = require('./gateway-resolver');
const { parseDecimal, parseMkDate } = require('./mapper');
const { getConnection } = require('../migrations/lib/connection');

function parseArgs() {
  const slugArg = process.argv.find((a) => a.startsWith('--slug='));
  const dirArg = process.argv.find((a) => a.startsWith('--dir='));
  const importIdArg = process.argv.find((a) => a.startsWith('--import-id='));
  const dryRun = process.argv.includes('--dry-run');

  const slug = slugArg ? slugArg.split('=')[1] : null;
  let dir = dirArg ? dirArg.split('=').slice(1).join('=') : null;

  if (!dir && importIdArg) {
    const importId = importIdArg.split('=')[1];
    dir = resolveExtractionRoot(`/tmp/mkauth-import/${importId}`);
  }

  if (!slug || !dir) {
    console.error(
      'Uso: node fix-imported-gateway.js --slug=SLUG --dir=/caminho/sql [--dry-run]\n' +
        '  ou: --import-id=UUID (busca em /tmp/mkauth-import/)',
    );
    process.exit(1);
  }

  return { slug, dir, dryRun };
}

function lancKey(login, dueDate, amount) {
  return `${login}|${dueDate}|${Number(amount).toFixed(2)}`;
}

async function main() {
  const { slug, dir, dryRun } = parseArgs();
  const schema = `provix_isp_${slug}`;

  const parsed = parseAll(dir);
  const providerGatewayInfo = resolveProviderGateway(parsed.sis_boleto || [], parsed.sis_lanc || []);
  const boletoById = buildBoletoIndex(parsed.sis_boleto || []);

  const lancIndex = new Map();
  for (const row of parsed.sis_lanc || []) {
    const login = String(row.login ?? '').trim();
    const dueDate = parseMkDate(row.datavenc);
    const amount = parseDecimal(row.valor);
    if (!login || !dueDate || amount == null) continue;

    lancIndex.set(lancKey(login, dueDate, amount), {
      gateway: resolveInvoiceGateway(row, boletoById, providerGatewayInfo.gateway),
      gateway_charge_id: resolveGatewayChargeId(row),
    });
  }

  const conn = await getConnection();
  try {
    const [invoices] = await conn.query(
      `SELECT i.id, i.due_date, i.amount, i.gateway, i.gateway_charge_id, c.pppoe_username
       FROM \`${schema}\`.\`invoices\` i
       INNER JOIN \`${schema}\`.\`contracts\` c ON c.id = i.contract_id
       WHERE i.notes LIKE 'Importado MK-Auth%'`,
    );

    let updated = 0;
    let unmatched = 0;
    let alreadyOk = 0;
    const gatewayCounts = {};
    const pendingUpdates = [];

    for (const inv of invoices) {
      const login = String(inv.pppoe_username || '').trim();
      const dueDate = inv.due_date instanceof Date
        ? inv.due_date.toISOString().slice(0, 10)
        : String(inv.due_date).slice(0, 10);
      const amount = Number(inv.amount);
      const mapped = lancIndex.get(lancKey(login, dueDate, amount));

      if (!mapped) {
        unmatched++;
        continue;
      }

      const sameGateway = (inv.gateway || null) === (mapped.gateway || null);
      const sameCharge =
        String(inv.gateway_charge_id || '') === String(mapped.gateway_charge_id || '');

      if (sameGateway && sameCharge) {
        alreadyOk++;
        continue;
      }

      if (mapped.gateway) {
        gatewayCounts[mapped.gateway] = (gatewayCounts[mapped.gateway] || 0) + 1;
      }

      pendingUpdates.push({
        id: inv.id,
        gateway: mapped.gateway,
        gateway_charge_id: mapped.gateway_charge_id,
      });
      updated++;
    }

    if (!dryRun && pendingUpdates.length) {
      const BATCH = 500;
      await conn.beginTransaction();
      try {
        for (let i = 0; i < pendingUpdates.length; i += BATCH) {
          const batch = pendingUpdates.slice(i, i + BATCH);
          for (const row of batch) {
            await conn.query(
              `UPDATE \`${schema}\`.\`invoices\`
               SET gateway = ?, gateway_charge_id = ?
               WHERE id = ?`,
              [row.gateway, row.gateway_charge_id, row.id],
            );
          }
          if ((i + BATCH) % 5000 === 0 || i + BATCH >= pendingUpdates.length) {
            await conn.commit();
            if (i + BATCH < pendingUpdates.length) {
              await conn.beginTransaction();
            }
          }
        }
      } catch (err) {
        await conn.rollback();
        throw err;
      }
    }

    console.log(JSON.stringify({
      slug,
      dry_run: dryRun,
      provider_gateway: providerGatewayInfo.gateway,
      sis_boleto_rows: (parsed.sis_boleto || []).length,
      sis_lanc_rows: (parsed.sis_lanc || []).length,
      invoices_mkauth: invoices.length,
      updated,
      already_ok: alreadyOk,
      unmatched,
      gateway_counts: gatewayCounts,
    }, null, 2));
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('ERRO:', err.message);
  process.exit(1);
});
