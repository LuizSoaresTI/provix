const IDENT = /^[A-Za-z0-9_-]+$/;

function assertIdent(value, label) {
  if (!IDENT.test(String(value || ''))) {
    throw new Error(`${label} invalido`);
  }
  return String(value);
}

function coreSchema() {
  return assertIdent(process.env.PROVIX_CORE_SCHEMA || 'provix_core', 'PROVIX_CORE_SCHEMA');
}

function radiusSchema() {
  return assertIdent(process.env.PROVIX_RADIUS_SCHEMA || 'provix_radius', 'PROVIX_RADIUS_SCHEMA');
}

function ispSchema(slug) {
  assertIdent(slug, 'slug');
  return `provix_isp_${slug}`;
}

function physicalSchema(scope, slug) {
  if (scope === 'isp') return ispSchema(slug);
  if (scope === 'core') return coreSchema();
  if (scope === 'radius') return radiusSchema();
  throw new Error(`escopo desconhecido: ${scope}`);
}

async function loadSnapshot(conn, schemaNames) {
  const names = [...new Set(schemaNames)];
  if (!names.length) {
    return { tables: new Set(), columns: new Map(), indexes: new Set(), constraints: new Set() };
  }
  const marks = names.map(() => '?').join(', ');
  const [tables] = await conn.query(
    `SELECT TABLE_SCHEMA, TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA IN (${marks})`,
    names,
  );
  const [columns] = await conn.query(
    `SELECT TABLE_SCHEMA, TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE
     FROM information_schema.COLUMNS WHERE TABLE_SCHEMA IN (${marks})`,
    names,
  );
  const [indexes] = await conn.query(
    `SELECT TABLE_SCHEMA, TABLE_NAME, INDEX_NAME
     FROM information_schema.STATISTICS WHERE TABLE_SCHEMA IN (${marks})`,
    names,
  );
  const [constraints] = await conn.query(
    `SELECT TABLE_SCHEMA, TABLE_NAME, CONSTRAINT_NAME
     FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA IN (${marks})`,
    names,
  );
  const snapshot = {
    tables: new Set(tables.map((r) => `${r.TABLE_SCHEMA}.${r.TABLE_NAME}`)),
    columns: new Map(
      columns.map((r) => [
        `${r.TABLE_SCHEMA}.${r.TABLE_NAME}.${r.COLUMN_NAME}`,
        { type: String(r.COLUMN_TYPE || '').toLowerCase(), nullable: r.IS_NULLABLE },
      ]),
    ),
    indexes: new Set(indexes.map((r) => `${r.TABLE_SCHEMA}.${r.TABLE_NAME}.${r.INDEX_NAME}`)),
    constraints: new Set(constraints.map((r) => `${r.TABLE_SCHEMA}.${r.TABLE_NAME}.${r.CONSTRAINT_NAME}`)),
  };
  return snapshot;
}

function objectPresent(snapshot, check, slug) {
  const schema = physicalSchema(check.scope, slug);
  if (check.kind === 'table') return snapshot.tables.has(`${schema}.${check.table}`);
  if (check.kind === 'column') return snapshot.columns.has(`${schema}.${check.table}.${check.column}`);
  if (check.kind === 'index') {
    const key = `${schema}.${check.table}.${check.index}`;
    return snapshot.indexes.has(key) || snapshot.constraints.has(key);
  }
  const col = snapshot.columns.get(`${schema}.${check.table}.${check.column}`);
  if (!col) return false;
  if (check.kind === 'enum') {
    return check.tokens.every((token) => col.type.includes(`'${String(token).toLowerCase()}'`));
  }
  if (check.kind === 'type') return col.type.startsWith(String(check.type).toLowerCase());
  if (check.kind === 'nullable') return col.nullable === 'YES';
  return false;
}

function objectLabel(check) {
  if (check.kind === 'table') return `${check.scope}.${check.table}`;
  if (check.kind === 'column') return `${check.scope}.${check.table}.${check.column}`;
  if (check.kind === 'index') return `${check.scope}.${check.table}.index.${check.index}`;
  if (check.kind === 'enum') return `${check.scope}.${check.table}.${check.column} enum:${check.tokens.join('|')}`;
  if (check.kind === 'type') return `${check.scope}.${check.table}.${check.column} tipo:${check.type}`;
  if (check.kind === 'nullable') return `${check.scope}.${check.table}.${check.column} nullable`;
  return JSON.stringify(check);
}

function classifyCell(registered, objects, snapshot, slug) {
  if (!objects.length) return registered ? 'ok_dml' : 'sem_registro_dml';
  const missing = objects.filter((check) => !objectPresent(snapshot, check, slug));
  const present = objects.length - missing.length;
  if (registered && present === objects.length) return 'ok';
  if (registered && present === 0) return 'registrada_sem_objetos';
  if (!registered && present === objects.length) return 'objetos_sem_registro';
  if (!registered && present === 0) return 'nao_aplicada';
  return 'parcial';
}

async function loadRegistry(conn) {
  const core = coreSchema();
  const [rows] = await conn.query(
    `SELECT slug, version, status FROM \`${core}\`.\`schema_migrations\``,
  );
  const map = new Map();
  for (const row of rows) map.set(`${row.slug}|${row.version}`, row.status);
  return map;
}

async function loadCatalog(conn) {
  const core = coreSchema();
  const [rows] = await conn.query(
    `SELECT version, status, script_path FROM \`${core}\`.\`schema_migration_versions\``,
  );
  return new Map(rows.map((row) => [row.version, row]));
}

module.exports = {
  assertIdent,
  coreSchema,
  radiusSchema,
  ispSchema,
  physicalSchema,
  loadSnapshot,
  objectPresent,
  objectLabel,
  classifyCell,
  loadRegistry,
  loadCatalog,
};
