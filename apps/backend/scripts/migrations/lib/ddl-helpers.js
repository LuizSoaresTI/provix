async function columnExists(conn, schema, table, column) {
  const [rows] = await conn.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [schema, table, column],
  );
  return rows.length > 0;
}

async function tableExists(conn, schema, table) {
  const [rows] = await conn.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? LIMIT 1`,
    [schema, table],
  );
  return rows.length > 0;
}

async function indexExists(conn, schema, table, indexName) {
  const [rows] = await conn.query(
    `SELECT INDEX_NAME FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [schema, table, indexName],
  );
  if (rows.length) return true;
  const [constraints] = await conn.query(
    `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? LIMIT 1`,
    [schema, table, indexName],
  );
  return constraints.length > 0;
}

async function addColumnIfMissing(conn, schema, table, column, definition, options = {}) {
  const exec = options.exec;
  if (await columnExists(conn, schema, table, column)) return false;
  let position = '';
  if (options.after && (await columnExists(conn, schema, table, options.after))) {
    position = ` AFTER \`${options.after}\``;
  }
  const algorithm = options.algorithm ? `, ALGORITHM=${options.algorithm}` : '';
  const sql =
    `ALTER TABLE \`${schema}\`.\`${table}\` ` +
    `ADD COLUMN \`${column}\` ${definition}${position}${algorithm}`;
  await exec(sql);
  return true;
}

async function addIndexIfMissing(conn, schema, table, indexName, columnsSql, options = {}) {
  const exec = options.exec;
  if (await indexExists(conn, schema, table, indexName)) return false;
  const unique = options.unique ? 'UNIQUE ' : '';
  const algorithm = options.algorithm ? `, ALGORITHM=${options.algorithm}` : '';
  const lock = options.lock ? `, LOCK=${options.lock}` : '';
  const sql =
    `ALTER TABLE \`${schema}\`.\`${table}\` ` +
    `ADD ${unique}INDEX \`${indexName}\` (${columnsSql})${algorithm}${lock}`;
  await exec(sql);
  return true;
}

async function createTableIfMissing(conn, schema, table, createSql, options = {}) {
  const exec = options.exec;
  if (await tableExists(conn, schema, table)) return false;
  await exec(createSql);
  return true;
}

function quoteEnum(values) {
  return values.map((value) => `'${String(value).replace(/'/g, "''")}'`).join(',');
}

/**
 * Acrescenta valores que faltam no fim do ENUM, sem reordenar nem remover os atuais.
 * Se a coluna nao existe, devolve missingColumn para o chamador decidir o ADD.
 */
async function enumAddValuesIfMissing(conn, schema, table, column, requiredValues, options = {}) {
  const exec = options.exec;
  const [rows] = await conn.query(
    `SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_COMMENT
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [schema, table, column],
  );
  if (!rows.length) return { missingColumn: true, changed: false };
  const row = rows[0];
  const current = [...String(row.COLUMN_TYPE).matchAll(/'([^']*)'/g)].map((m) => m[1]);
  const missing = requiredValues.filter((value) => !current.includes(value));
  if (!missing.length) return { missingColumn: false, changed: false, values: current };
  const next = current.concat(missing);
  const nullable = row.IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL';
  let defaultSql = '';
  if (row.COLUMN_DEFAULT != null) {
    let def = String(row.COLUMN_DEFAULT);
    if (def.length >= 2 && def.startsWith("'") && def.endsWith("'")) {
      def = def.slice(1, -1).replace(/''/g, "'");
    }
    defaultSql = ` DEFAULT '${def.replace(/'/g, "''")}'`;
  } else if (row.IS_NULLABLE === 'YES') {
    defaultSql = ' DEFAULT NULL';
  }
  const comment = row.COLUMN_COMMENT
    ? ` COMMENT '${String(row.COLUMN_COMMENT).replace(/'/g, "''")}'`
    : '';
  const sql =
    `ALTER TABLE \`${schema}\`.\`${table}\` ` +
    `MODIFY \`${column}\` ENUM(${quoteEnum(next)}) ${nullable}${defaultSql}${comment}`;
  await exec(sql);
  return { missingColumn: false, changed: true, values: next, sql };
}

module.exports = {
  columnExists,
  tableExists,
  indexExists,
  addColumnIfMissing,
  addIndexIfMissing,
  createTableIfMissing,
  enumAddValuesIfMissing,
};
