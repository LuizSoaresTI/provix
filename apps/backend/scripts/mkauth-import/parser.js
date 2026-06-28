const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { extractInserts, normalizeTableName, extractCreateTableColumns, findSqlStatementEnd } = require('./sql-parse.util');

const TABLE_FILES = {
  nas: ['nas.sql'],
  sis_plano: ['sis_plano.sql'],
  sis_cliente: ['sis_cliente.sql'],
  radcheck: ['radcheck.sql'],
  radusergroup: ['radusergroup.sql'],
  radacct: ['radacct.sql'],
  sis_lanc: ['sis_lanc.sql'],
  sis_boleto: ['sis_boleto.sql'],
};

const EXPECTED_TABLE_KEYS = Object.keys(TABLE_FILES);

function listSqlFilesRecursive(rootDir, acc = []) {
  if (!rootDir || !fs.existsSync(rootDir)) return acc;
  let entries;
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return acc;
  }

  for (const entry of entries) {
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      listSqlFilesRecursive(full, acc);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.sql')) {
      acc.push(full);
    }
  }
  return acc;
}

function findSqlFile(rootDir, candidates) {
  const allSql = listSqlFilesRecursive(rootDir);
  for (const name of candidates) {
    const lower = name.toLowerCase();
    const hit = allSql.find((f) => path.basename(f).toLowerCase() === lower);
    if (hit) return hit;
  }
  for (const name of candidates) {
    const base = name.replace('.sql', '').toLowerCase();
    const hit = allSql.find((f) => path.basename(f).toLowerCase().includes(base));
    if (hit) return hit;
  }
  return null;
}

/**
 * Localiza arquivos esperados em qualquer subpasta da arvore extraida.
 */
function discoverExpectedSqlFiles(rootDir) {
  const found = {};
  const missing = [];

  for (const tableKey of EXPECTED_TABLE_KEYS) {
    const file = findSqlFile(rootDir, TABLE_FILES[tableKey]);
    if (file) {
      found[tableKey] = file;
    } else {
      missing.push(tableKey);
    }
  }

  const allSqlFiles = listSqlFilesRecursive(rootDir).map((f) => path.relative(rootDir, f));

  return { found, missing, allSqlFiles };
}

/**
 * Raiz da extracao do .maz (nunca assume subpasta fixa com os .sql).
 */
function resolveExtractionRoot(importDir) {
  const extracted = path.join(importDir, 'sql');
  if (fs.existsSync(extracted)) return extracted;
  return importDir;
}

/** @deprecated use resolveExtractionRoot */
function resolveSqlRoot(importDir) {
  return resolveExtractionRoot(importDir);
}

function readSqlFile(filePath) {
  const buf = fs.readFileSync(filePath);
  try {
    return buf.toString('latin1');
  } catch {
    return buf.toString('utf8');
  }
}

function detectMalformedInserts(content, tableKey, errors) {
  const target = tableKey === 'sis_plano' ? 'sis_plano' : tableKey;
  const schemaColumns = extractCreateTableColumns(content, target);
  const re = /INSERT\s+INTO\s+[`"]?(\w+)[`"]?/gi;
  let match;
  let blockNo = 0;
  let totalParsedInBlocks = 0;

  while ((match = re.exec(content)) !== null) {
    if (normalizeTableName(match[1]) !== normalizeTableName(target)) continue;
    blockNo++;
    const start = match.index;
    const end = findSqlStatementEnd(content, start);
    const block = content.slice(start, end + 1);

    try {
      const rows = extractInserts(block, target, schemaColumns);
      totalParsedInBlocks += rows.length;
      if (rows.length === 0 && /VALUES/i.test(block)) {
        errors.push(
          `${tableKey}: INSERT malformado ignorado (bloco ${blockNo}) — VALUES presente mas nenhum registro extraido`,
        );
      }
    } catch (err) {
      errors.push(`${tableKey}: INSERT malformado bloco ${blockNo}: ${err.message}`);
    }
  }

  return { insertBlocks: blockNo, parsedInBlocks: totalParsedInBlocks };
}

function parseTable(dir, tableKey) {
  const file = findSqlFile(dir, TABLE_FILES[tableKey]);
  if (!file) {
    return { rows: [], errors: [`Arquivo nao encontrado para tabela ${tableKey}`], file: null };
  }

  const errors = [];
  let rows = [];
  const sqlTable = tableKey === 'sis_plano' ? 'sis_plano' : tableKey;
  try {
    const content = readSqlFile(file);
    const schemaColumns = extractCreateTableColumns(content, sqlTable);
    rows = extractInserts(content, sqlTable, schemaColumns);
    if (schemaColumns && rows.some((r) => r.__values)) {
      errors.push(
        `${tableKey}: alguns INSERTs sem mapeamento de colunas (schema=${schemaColumns.length} colunas)`,
      );
    }
    if (!schemaColumns && rows.some((r) => r.__values)) {
      errors.push(
        `${tableKey}: CREATE TABLE ausente no dump — INSERTs sem lista de colunas nao mapeados`,
      );
    }
    const audit = detectMalformedInserts(content, tableKey, errors);
    if (audit.insertBlocks > 0 && audit.parsedInBlocks !== rows.length) {
      errors.push(
        `${tableKey}: auditoria INSERTs — ${audit.insertBlocks} blocos, ${audit.parsedInBlocks} registros nos blocos vs ${rows.length} no parse completo`,
      );
    }
  } catch (err) {
    errors.push(`${tableKey}: ${err.message}`);
  }

  return { rows, errors, file };
}

/**
 * radacct: mantem apenas a sessao mais recente por username (streaming).
 */
function readSchemaHeader(filePath, tableName, maxBytes = 256 * 1024) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(maxBytes);
    const bytesRead = fs.readSync(fd, buf, 0, maxBytes, 0);
    const head = buf.slice(0, bytesRead).toString('latin1');
    return extractCreateTableColumns(head, tableName);
  } finally {
    fs.closeSync(fd);
  }
}

async function parseRadacctLatest(dir) {
  const file = findSqlFile(dir, TABLE_FILES.radacct);
  if (!file) {
    return { sessions: new Map(), errors: ['radacct.sql nao encontrado'], file: null };
  }

  const schemaColumns = readSchemaHeader(file, 'radacct');
  const sessions = new Map();
  const errors = [];
  if (!schemaColumns) {
    errors.push(
      'radacct: CREATE TABLE nao encontrado no cabecalho — tentando colunas explicitas no INSERT',
    );
  }
  let lineNo = 0;
  let insertBuffer = null;

  const stream = fs.createReadStream(file, { encoding: 'latin1' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  function processRadacctSql(sqlChunk, atLine) {
    try {
      const rows = extractInserts(sqlChunk, 'radacct', schemaColumns || undefined);
      for (const row of rows) {
        const username = row.username ?? row.UserName;
        const nasip = row.nasipaddress ?? row.nasipAddress;
        const startRaw = row.acctstarttime ?? row.acctStartTime;
        if (!username) continue;

        const loginKey = String(username).trim();
        const startMs = parseDateTimeMs(startRaw);
        const prev = sessions.get(loginKey);
        if (!prev || startMs >= prev.startMs) {
          sessions.set(loginKey, {
            username: loginKey,
            nasipaddress: nasip ? String(nasip).trim() : null,
            acctstarttime: startRaw,
            startMs,
          });
        }
      }
    } catch (err) {
      errors.push(`radacct linha ${atLine}: ${err.message}`);
    }
  }

  for await (const line of rl) {
    lineNo++;
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (insertBuffer !== null) {
      insertBuffer += ` ${trimmed}`;
      if (trimmed.includes(';')) {
        const endIdx = findSqlStatementEnd(insertBuffer, 0);
        if (insertBuffer[endIdx] === ';') {
          processRadacctSql(insertBuffer.slice(0, endIdx + 1), lineNo);
          insertBuffer = null;
        }
      }
      continue;
    }

    if (!/INSERT/i.test(trimmed) || !/radacct/i.test(trimmed)) continue;

    if (trimmed.includes(';')) {
      const endIdx = findSqlStatementEnd(trimmed, 0);
      if (trimmed[endIdx] === ';') {
        processRadacctSql(trimmed, lineNo);
        continue;
      }
    }
    insertBuffer = trimmed;
  }

  if (insertBuffer) {
    processRadacctSql(insertBuffer, lineNo);
  }

  return { sessions, errors, file };
}

function parseDateTimeMs(value) {
  if (!value) return 0;
  const s = String(value).trim();
  const d = new Date(s.replace(' ', 'T'));
  const ms = d.getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function isPasswordAttribute(attribute) {
  const normalized = String(attribute ?? '')
    .trim()
    .toLowerCase();
  return normalized.includes('password');
}

function parseRadcheck(rows) {
  const passwords = new Map();
  const macBindings = [];

  for (const row of rows) {
    const username = row.username ?? row.UserName;
    const attribute = String(row.attribute ?? row.Attribute ?? '').trim();
    const value = row.value ?? row.Value;
    const tipo = String(row.tipo ?? row.Tipo ?? '').trim().toLowerCase();

    if (!username) continue;

    if (isPasswordAttribute(attribute)) {
      passwords.set(username, value != null ? String(value) : null);
    } else if (tipo === 'mac') {
      macBindings.push({ username, attribute, value });
    }
  }

  return { passwords, macBindings };
}

function parseAll(dir) {
  const parseErrors = [];

  const nas = parseTable(dir, 'nas');
  const sisPlano = parseTable(dir, 'sis_plano');
  const sisCliente = parseTable(dir, 'sis_cliente');
  const radcheckRaw = parseTable(dir, 'radcheck');
  const radusergroup = parseTable(dir, 'radusergroup');
  const sisLanc = parseTable(dir, 'sis_lanc');
  const sisBoleto = parseTable(dir, 'sis_boleto');

  parseErrors.push(
    ...nas.errors,
    ...sisPlano.errors,
    ...sisCliente.errors,
    ...radcheckRaw.errors,
    ...radusergroup.errors,
    ...sisLanc.errors,
    ...sisBoleto.errors,
  );

  const radcheck = parseRadcheck(radcheckRaw.rows);

  const userGroups = new Map();
  for (const row of radusergroup.rows) {
    const username = row.username ?? row.UserName;
    const groupname = row.groupname ?? row.groupName;
    if (username) userGroups.set(username, groupname);
  }

  return {
    nas: nas.rows,
    sis_plano: sisPlano.rows,
    sis_cliente: sisCliente.rows,
    sis_lanc: sisLanc.rows,
    sis_boleto: sisBoleto.rows,
    radcheck,
    radusergroup: userGroups,
    files: {
      nas: nas.file,
      sis_plano: sisPlano.file,
      sis_cliente: sisCliente.file,
      sis_lanc: sisLanc.file,
      sis_boleto: sisBoleto.file,
      radcheck: radcheckRaw.file,
      radusergroup: radusergroup.file,
    },
    parseErrors,
  };
}

async function parseAllAsync(dir) {
  const base = parseAll(dir);
  const radacct = await parseRadacctLatest(dir);
  base.radacct = radacct.sessions;
  base.parseErrors.push(...radacct.errors);
  base.files.radacct = radacct.file;
  return base;
}

module.exports = {
  parseAll,
  parseAllAsync,
  parseRadacctLatest,
  parseRadcheck,
  readSqlFile,
  findSqlFile,
  listSqlFilesRecursive,
  discoverExpectedSqlFiles,
  resolveExtractionRoot,
  resolveSqlRoot,
};
