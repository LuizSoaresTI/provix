const path = require('path');
const fs = require('fs');
const { parseAllAsync, discoverExpectedSqlFiles } = require('./parser');
const { buildPreviewModel } = require('./mapper');
const { getConnection } = require('../migrations/lib/connection');
const {
  ensureBatchTables,
  purgeAllMkauthBatches,
  assertForceReplaceAllowed,
  createBatch,
  trackEntity,
  newBatchUuid,
  batchNotesTag,
  NOTES_PREFIX,
} = require('./batch-tracker');

async function assertProviderExists(conn, slug) {
  const [rows] = await conn.query(
    `SELECT id, slug, company_name, status FROM provix_core.providers WHERE slug = ? LIMIT 1`,
    [slug],
  );
  if (!rows.length) {
    throw new Error(`Provedor "${slug}" nao encontrado em provix_core.providers`);
  }
  return rows[0];
}

async function getEntityCounts(conn, slug) {
  const schema = `provix_isp_${slug}`;
  const tables = ['clients', 'contracts', 'invoices', 'service_plans', 'nas', 'pops'];
  const counts = {};

  for (const table of tables) {
    const [rows] = await conn.query(`SELECT COUNT(*) AS c FROM \`${schema}\`.\`${table}\``);
    counts[table] = Number(rows[0]?.c ?? 0);
  }

  return counts;
}

async function assertEmptyOrForced(conn, slug, force) {
  const counts = await getEntityCounts(conn, slug);
  const hasData =
    counts.clients > 0 || counts.contracts > 0 || counts.invoices > 0;

  if (hasData && !force) {
    throw new Error(
      `Provedor "${slug}" ja possui dados (clients=${counts.clients}, contracts=${counts.contracts}, invoices=${counts.invoices}). Use --forcar para substituir o lote MK-Auth anterior.`,
    );
  }

  return counts;
}

async function runPreview({ dir, slug }) {
  const discovery = discoverExpectedSqlFiles(dir);
  const parsed = await parseAllAsync(dir);
  const preview = buildPreviewModel(parsed);
  preview.slug = slug;
  preview.source_dir = path.resolve(dir);
  preview.missing_tables = discovery.missing;
  preview.sql_files_found = Object.fromEntries(
    Object.entries(discovery.found).map(([key, filePath]) => [key, path.relative(dir, filePath)]),
  );

  for (const tableKey of discovery.missing) {
    const fileName = {
      nas: 'nas.sql',
      sis_plano: 'sis_plano.sql',
      sis_cliente: 'sis_cliente.sql',
      radcheck: 'radcheck.sql',
      radusergroup: 'radusergroup.sql',
      radacct: 'radacct.sql',
      sis_lanc: 'sis_lanc.sql',
      sis_boleto: 'sis_boleto.sql',
    }[tableKey] || `${tableKey}.sql`;
    const msg = `Tabela ${tableKey}: arquivo ${fileName} nao encontrado na arvore extraida`;
    if (!preview.parse_errors.includes(msg)) {
      preview.parse_errors.push(msg);
    }
  }

  if (slug) {
    const conn = await getConnection();
    try {
      preview.provider = await assertProviderExists(conn, slug);
      preview.existing_counts = await getEntityCounts(conn, slug);
    } finally {
      await conn.end();
    }
  }

  return preview;
}

function filterApprovedPlans(plans, approvedPlanNames) {
  const approved = new Set((approvedPlanNames || []).map((n) => n.toLowerCase()));
  return plans.filter((p) => !p.review || approved.has(p.name.toLowerCase()));
}

function rebuildLoginIndex(clients, contracts) {
  const loginIndex = new Map();
  for (let i = 0; i < clients.length; i++) {
    loginIndex.set(clients[i].mk_login, { client: clients[i], contract: contracts[i] });
  }
  return loginIndex;
}

function applyBatchToNotes(notes, batchUuid) {
  const tag = batchNotesTag(batchUuid);
  if (!notes) return tag;
  if (String(notes).includes('batch=')) return String(notes);
  if (String(notes).startsWith(NOTES_PREFIX)) {
    return String(notes).replace(NOTES_PREFIX, tag);
  }
  return `${tag} ${notes}`;
}

async function runCommit({
  dir,
  slug,
  previewFile,
  previewData,
  approvedPlans,
  force,
  confirmManualData,
}) {
  const conn = await getConnection();
  const schema = `provix_isp_${slug}`;

  try {
    await assertProviderExists(conn, slug);
    await ensureBatchTables(conn, schema);
    const beforeCounts = await assertEmptyOrForced(conn, slug, force);

    if (force && (beforeCounts.clients > 0 || beforeCounts.contracts > 0 || beforeCounts.invoices > 0)) {
      await assertForceReplaceAllowed(conn, schema, { confirmManualData: Boolean(confirmManualData) });
      await conn.beginTransaction();
      try {
        await purgeAllMkauthBatches(conn, schema);
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      }
    }

    let preview;
    if (previewData) {
      preview = previewData;
    } else if (previewFile && fs.existsSync(previewFile)) {
      preview = JSON.parse(fs.readFileSync(previewFile, 'utf8'));
    } else {
      preview = await runPreview({ dir, slug });
    }

    const approvedSet = new Set((approvedPlans || []).map((n) => n.toLowerCase()));
    const plansToImport = preview.data.plans.filter(
      (p) => !p.review || approvedSet.has(p.name.toLowerCase()),
    );
    const planNamesOk = new Set(plansToImport.map((p) => p.name.toLowerCase()));

    const clients = [];
    const contracts = [];
    for (let i = 0; i < preview.data.clients.length; i++) {
      const c = preview.data.clients[i];
      const ct = preview.data.contracts[i];
      if (!planNamesOk.has(String(ct.plan_name).toLowerCase())) continue;
      clients.push(c);
      contracts.push(ct);
    }

    const loginIndex = rebuildLoginIndex(clients, contracts);
    const invoices = preview.data.invoices.filter((inv) => loginIndex.has(inv.mk_login));

    const batchUuid = newBatchUuid();
    const mazImportId = preview.import_id || null;

    await conn.beginTransaction();

    const popIdByKey = new Map();
    const nasIdByKey = new Map();
    const planIdByName = new Map();
    const clientIdByLogin = new Map();
    const contractIdByLogin = new Map();
    let batchId = null;

    batchId = await createBatch(conn, schema, {
      batchUuid,
      mazImportId,
      slug,
      insertedCounts: {},
    });

    for (const pop of preview.data.pops) {
      const key = pop.name;
      const [result] = await conn.query(
        `INSERT INTO \`${schema}\`.\`pops\` (name, description, address, city, lat, lng, is_active)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
        [pop.name, pop.description, pop.address, pop.city, pop.lat, pop.lng],
      );
      popIdByKey.set(key, result.insertId);
      popIdByKey.set(pop.name, result.insertId);
      await trackEntity(conn, schema, batchId, 'pop', result.insertId);
    }

    for (const nas of preview.data.nas) {
      const popId = popIdByKey.get(nas.pop_key) || null;
      const nasNotes = applyBatchToNotes(nas.notes, batchUuid);
      const [result] = await conn.query(
        `INSERT INTO \`${schema}\`.\`nas\` (pop_id, name, type, host, port, blocking_profile, blocking_pool, notes, is_active)
         VALUES (?, ?, ?, ?, 8728, 'bloqueio', '10.24.0.0/22', ?, 1)`,
        [popId, nas.name, nas.type, nas.host, nasNotes],
      );
      nasIdByKey.set(nas.pop_key, result.insertId);
      nasIdByKey.set(nas.host, result.insertId);
      await trackEntity(conn, schema, batchId, 'nas', result.insertId);
    }

    for (const plan of plansToImport) {
      const [result] = await conn.query(
        `INSERT INTO \`${schema}\`.\`service_plans\`
          (name, download_mbps, upload_mbps, price, promo_enabled, is_active, description)
         VALUES (?, ?, ?, ?, 0, 1, ?)`,
        [
          plan.name,
          plan.download_mbps,
          plan.upload_mbps,
          plan.price,
          applyBatchToNotes(null, batchUuid),
        ],
      );
      planIdByName.set(plan.name.toLowerCase(), result.insertId);
      await trackEntity(conn, schema, batchId, 'service_plan', result.insertId);
    }

    for (const client of clients) {
      const [result] = await conn.query(
        `INSERT INTO \`${schema}\`.\`clients\`
          (name, cpf_cnpj, email, phone, whatsapp, status, address_street, address_neighborhood, address_city, address_zip, notes)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`,
        [
          client.name,
          client.cpf_cnpj,
          client.email,
          client.phone,
          client.whatsapp,
          client.address_street,
          client.address_neighborhood,
          client.address_city,
          client.address_zip,
          applyBatchToNotes(client.notes, batchUuid),
        ],
      );
      clientIdByLogin.set(client.mk_login, result.insertId);
      await trackEntity(conn, schema, batchId, 'client', result.insertId);
    }

    for (const contract of contracts) {
      const clientId = clientIdByLogin.get(contract.mk_login);
      const planId = planIdByName.get(String(contract.plan_name).toLowerCase());
      const popId = contract.pop_key ? popIdByKey.get(contract.pop_key) || null : null;
      const nasId = contract.nas_key ? nasIdByKey.get(contract.nas_key) || null : null;
      const contractNotes = applyBatchToNotes(
        contract.notes || `Importado MK-Auth login=${contract.mk_login}`,
        batchUuid,
      );

      const [result] = await conn.query(
        `INSERT INTO \`${schema}\`.\`contracts\`
          (type, client_id, service_plan_id, pop_id, nas_id, pppoe_username, pppoe_password, mac_address,
           price, payment_method, payment_type, due_day, start_date, status, status_changed_at, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)`,
        [
          contract.type,
          clientId,
          planId,
          popId,
          nasId,
          contract.pppoe_username,
          contract.pppoe_password,
          contract.mac_address,
          contract.price,
          contract.payment_method,
          contract.payment_type,
          contract.due_day,
          contract.start_date,
          contract.status,
          contractNotes,
        ],
      );
      contractIdByLogin.set(contract.mk_login, result.insertId);
      await trackEntity(conn, schema, batchId, 'contract', result.insertId);
    }

    let invoicesInserted = 0;
    for (const inv of invoices) {
      const clientId = clientIdByLogin.get(inv.mk_login);
      const contractId = contractIdByLogin.get(inv.mk_login);
      if (!clientId || !contractId) continue;

      const [result] = await conn.query(
        `INSERT INTO \`${schema}\`.\`invoices\`
          (contract_id, client_id, reference_month, amount, discount, fine, interest, total, status, due_date,
           paid_at, payment_method, gateway, gateway_charge_id, boleto_barcode, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          contractId,
          clientId,
          inv.reference_month,
          inv.amount,
          inv.discount,
          inv.fine,
          inv.interest,
          inv.total,
          inv.status,
          inv.due_date,
          inv.paid_at,
          inv.payment_method,
          inv.gateway ?? null,
          inv.gateway_charge_id ?? null,
          inv.boleto_barcode,
          applyBatchToNotes(inv.notes, batchUuid),
        ],
      );
      await trackEntity(conn, schema, batchId, 'invoice', result.insertId);
      invoicesInserted++;
    }

    const insertedCounts = {
      pops: preview.data.pops.length,
      nas: preview.data.nas.length,
      service_plans: plansToImport.length,
      clients: clients.length,
      contracts: contracts.length,
      invoices: invoicesInserted,
    };

    await conn.query(
      `UPDATE \`${schema}\`.\`mkauth_import_batches\` SET inserted_counts = ? WHERE id = ?`,
      [JSON.stringify(insertedCounts), batchId],
    );

    await conn.commit();

    const afterCounts = await getEntityCounts(conn, slug);

    return {
      slug,
      batch_uuid: batchUuid,
      maz_import_id: mazImportId,
      replaced_previous_batch: Boolean(force && (beforeCounts.invoices > 0 || beforeCounts.clients > 0)),
      before_counts: beforeCounts,
      inserted: insertedCounts,
      skipped: {
        plans_in_review: preview.data.plans.filter((p) => p.review && !approvedSet.has(p.name.toLowerCase())).length,
        clients_without_plan: preview.clients_without_plan?.length || 0,
      },
      after_counts: afterCounts,
    };
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    await conn.end();
  }
}

function previewStoragePath(importDir, slug) {
  return path.join(importDir, `preview-${slug}.json`);
}

function savePreviewToFile(importDir, slug, preview) {
  const filePath = previewStoragePath(importDir, slug);
  fs.writeFileSync(filePath, JSON.stringify(preview, null, 2), 'utf8');
  return filePath;
}

function loadPreviewFromFile(importDir, slug) {
  const filePath = previewStoragePath(importDir, slug);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Previa nao encontrada para importId/slug. Gere a previa antes do commit.`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function sanitizePreviewForApi(preview) {
  const nameByLogin = new Map();
  for (const client of preview.data?.clients || []) {
    if (client.mk_login) nameByLogin.set(client.mk_login, client.name);
  }

  return {
    generated_at: preview.generated_at,
    slug: preview.slug,
    import_id: preview.import_id || null,
    provider: preview.provider
      ? {
          id: preview.provider.id,
          slug: preview.provider.slug,
          company_name: preview.provider.company_name,
          status: preview.provider.status,
        }
      : null,
    existing_counts: preview.existing_counts || null,
    counts: preview.counts,
    plans_for_review: preview.plans_for_review || [],
    clients_without_nas: (preview.clients_without_nas || []).map((item) => ({
      login: item.login,
      name: nameByLogin.get(item.login) || item.login,
      reason: item.reason,
    })),
    clients_without_plan_count: (preview.clients_without_plan || []).length,
    invoices_by_status: preview.invoices_by_status || {},
    invoices_by_gateway: preview.invoices_by_gateway || {},
    provider_gateway: preview.provider_gateway || null,
    sis_boleto_summary: preview.sis_boleto_summary || [],
    parse_errors: preview.parse_errors || [],
    missing_tables: preview.missing_tables || [],
    sql_files_found: preview.sql_files_found || {},
  };
}

module.exports = {
  runPreview,
  runCommit,
  getEntityCounts,
  assertEmptyOrForced,
  previewStoragePath,
  savePreviewToFile,
  loadPreviewFromFile,
  sanitizePreviewForApi,
};
