/**
 * Rastreamento de lotes de importacao MK-Auth por provedor.
 */
const { randomUUID } = require('crypto');

const NOTES_PREFIX = 'Importado MK-Auth';
const BATCH_NOTES_RE = /Importado MK-Auth(?: batch=([0-9a-f-]{36}))?/i;

function batchNotesTag(batchUuid) {
  return `${NOTES_PREFIX} batch=${batchUuid}`;
}

function isMkauthClientNotes(notes) {
  return typeof notes === 'string' && /^Importado MK-Auth(?: batch=[0-9a-f-]{36})? login=/.test(notes);
}

function isMkauthContractNotes(notes) {
  return typeof notes === 'string' && notes.startsWith(NOTES_PREFIX);
}

function isMkauthInvoiceNotes(notes) {
  return typeof notes === 'string' && /^Importado MK-Auth(?: batch=[0-9a-f-]{36})?(?: tipocob=|$)/.test(notes);
}

function isMkauthNasNotes(notes) {
  return typeof notes === 'string' && notes.startsWith(NOTES_PREFIX);
}

async function ensureBatchTables(conn, schema) {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`mkauth_import_batches\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`batch_uuid\` VARCHAR(36) NOT NULL,
      \`maz_import_id\` VARCHAR(36) NULL,
      \`slug\` VARCHAR(100) NOT NULL,
      \`committed_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`inserted_counts\` JSON NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_mkauth_batch_uuid\` (\`batch_uuid\`),
      KEY \`idx_mkauth_batches_committed\` (\`committed_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${schema}\`.\`mkauth_import_entities\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`batch_id\` INT UNSIGNED NOT NULL,
      \`entity_type\` ENUM('pop','nas','service_plan','client','contract','invoice') NOT NULL,
      \`entity_id\` INT UNSIGNED NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_mkauth_entity\` (\`batch_id\`, \`entity_type\`, \`entity_id\`),
      KEY \`idx_mkauth_entities_batch\` (\`batch_id\`),
      KEY \`idx_mkauth_entities_lookup\` (\`entity_type\`, \`entity_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function countManualData(conn, schema) {
  const [[clients]] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`clients\`
     WHERE notes IS NULL OR notes NOT LIKE 'Importado MK-Auth login=%'`,
  );
  const [[contracts]] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`contracts\`
     WHERE notes IS NULL OR notes NOT LIKE 'Importado MK-Auth%'`,
  );
  const [[invoices]] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`invoices\`
     WHERE notes IS NULL OR notes NOT LIKE 'Importado MK-Auth%'`,
  );

  return {
    clients: Number(clients?.c ?? 0),
    contracts: Number(contracts?.c ?? 0),
    invoices: Number(invoices?.c ?? 0),
  };
}

async function hasMkauthImportedData(conn, schema) {
  const [[batchRows]] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`mkauth_import_batches\``,
  ).catch(() => [[{ c: 0 }]]);

  if (Number(batchRows?.c ?? 0) > 0) return true;

  const [[inv]] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`invoices\` WHERE notes LIKE 'Importado MK-Auth%'`,
  );
  return Number(inv?.c ?? 0) > 0;
}

const DELETE_ENTITY_ORDER = ['invoice', 'contract', 'client', 'service_plan', 'nas', 'pop'];
const ENTITY_TABLE = {
  invoice: 'invoices',
  contract: 'contracts',
  client: 'clients',
  service_plan: 'service_plans',
  nas: 'nas',
  pop: 'pops',
};

async function deleteBatchEntities(conn, schema, batchId) {
  for (const entityType of DELETE_ENTITY_ORDER) {
    const table = ENTITY_TABLE[entityType];
    const [rows] = await conn.query(
      `SELECT entity_id FROM \`${schema}\`.\`mkauth_import_entities\`
       WHERE batch_id = ? AND entity_type = ?`,
      [batchId, entityType],
    );
    if (!rows.length) continue;

    const ids = rows.map((r) => r.entity_id);
    await conn.query(`DELETE FROM \`${schema}\`.\`${table}\` WHERE id IN (?)`, [ids]);
    await conn.query(
      `DELETE FROM \`${schema}\`.\`mkauth_import_entities\`
       WHERE batch_id = ? AND entity_type = ?`,
      [batchId, entityType],
    );
  }
}

async function purgeLegacyMkauthByNotes(conn, schema) {
  await conn.query(
    `DELETE FROM \`${schema}\`.\`invoices\` WHERE notes LIKE 'Importado MK-Auth%'`,
  );
  await conn.query(
    `DELETE FROM \`${schema}\`.\`contracts\` WHERE notes LIKE 'Importado MK-Auth%'`,
  );
  await conn.query(
    `DELETE FROM \`${schema}\`.\`clients\` WHERE notes LIKE 'Importado MK-Auth login=%'`,
  );
  await conn.query(
    `DELETE FROM \`${schema}\`.\`nas\` WHERE notes LIKE 'Importado MK-Auth%'`,
  );
  await conn.query(
    `DELETE FROM \`${schema}\`.\`pops\` p
     WHERE NOT EXISTS (SELECT 1 FROM \`${schema}\`.\`nas\` n WHERE n.pop_id = p.id)`,
  );
  await conn.query(
    `DELETE FROM \`${schema}\`.\`service_plans\` sp
     WHERE NOT EXISTS (SELECT 1 FROM \`${schema}\`.\`contracts\` c WHERE c.service_plan_id = sp.id)`,
  );
}

async function purgeAllMkauthBatches(conn, schema) {
  const [batches] = await conn.query(
    `SELECT id FROM \`${schema}\`.\`mkauth_import_batches\` ORDER BY id ASC`,
  ).catch(() => [[]]);

  for (const batch of batches) {
    await deleteBatchEntities(conn, schema, batch.id);
  }

  await conn.query(`DELETE FROM \`${schema}\`.\`mkauth_import_batches\``).catch(() => {});
  await purgeLegacyMkauthByNotes(conn, schema);
}

async function assertForceReplaceAllowed(conn, schema, { confirmManualData }) {
  const manual = await countManualData(conn, schema);
  const hasManual =
    manual.clients > 0 || manual.contracts > 0 || manual.invoices > 0;

  if (hasManual && !confirmManualData) {
    throw new Error(
      `Provedor possui dados manuais nao rastreaveis como MK-Auth (clients=${manual.clients}, contracts=${manual.contracts}, invoices=${manual.invoices}). ` +
        'Use confirmarDadosManuais=true apenas se tiver certeza de que esses registros podem coexistir com a nova importacao (dados MK-Auth anteriores serao removidos).',
    );
  }

  const hasMkauth = await hasMkauthImportedData(conn, schema);
  if (!hasMkauth && (manual.clients > 0 || manual.contracts > 0 || manual.invoices > 0)) {
    throw new Error(
      `Provedor possui dados que nao sao de importacao MK-Auth (clients=${manual.clients}, contracts=${manual.contracts}, invoices=${manual.invoices}). ` +
        'Forcar substituicao so e permitido quando os dados existentes sao de um lote MK-Auth anterior ou o provedor esta vazio.',
    );
  }
}

async function createBatch(conn, schema, { batchUuid, mazImportId, slug, insertedCounts }) {
  const [result] = await conn.query(
    `INSERT INTO \`${schema}\`.\`mkauth_import_batches\`
      (batch_uuid, maz_import_id, slug, inserted_counts)
     VALUES (?, ?, ?, ?)`,
    [batchUuid, mazImportId || null, slug, JSON.stringify(insertedCounts || {})],
  );
  return result.insertId;
}

async function trackEntity(conn, schema, batchId, entityType, entityId) {
  await conn.query(
    `INSERT INTO \`${schema}\`.\`mkauth_import_entities\` (batch_id, entity_type, entity_id)
     VALUES (?, ?, ?)`,
    [batchId, entityType, entityId],
  );
}

function newBatchUuid() {
  return randomUUID();
}

module.exports = {
  NOTES_PREFIX,
  BATCH_NOTES_RE,
  batchNotesTag,
  isMkauthClientNotes,
  isMkauthContractNotes,
  isMkauthInvoiceNotes,
  isMkauthNasNotes,
  ensureBatchTables,
  countManualData,
  hasMkauthImportedData,
  purgeAllMkauthBatches,
  assertForceReplaceAllowed,
  createBatch,
  trackEntity,
  newBatchUuid,
};
