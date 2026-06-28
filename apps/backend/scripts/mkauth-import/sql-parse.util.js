/**
 * Utilitarios para parse de INSERT INTO em dumps SQL (MK-Auth / latin1).
 */

function unescapeSqlString(raw) {
  return raw.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
}

/**
 * Parseia uma lista de valores SQL: (a,'b',NULL),(...)
 * Retorna array de arrays (cada linha = array de valores).
 */
function parseInsertValuesBlock(block) {
  const rows = [];
  let i = 0;
  const len = block.length;

  while (i < len) {
    while (i < len && block[i] !== '(') i++;
    if (i >= len) break;

    i++;
    const row = [];
    let current = '';
    let inString = false;
    let stringQuote = null;

    while (i < len) {
      const ch = block[i];

      if (inString) {
        if (ch === '\\' && i + 1 < len) {
          current += ch + block[i + 1];
          i += 2;
          continue;
        }
        if (ch === stringQuote) {
          if (block[i + 1] === stringQuote) {
            current += ch;
            i += 2;
            continue;
          }
          row.push(unescapeSqlString(current));
          current = '';
          inString = false;
          stringQuote = null;
          i++;
          continue;
        }
        current += ch;
        i++;
        continue;
      }

      if (ch === "'" || ch === '"') {
        inString = true;
        stringQuote = ch;
        i++;
        continue;
      }

      if (ch === ')') {
        const trimmed = current.trim();
        if (trimmed.length > 0) {
          row.push(parseScalar(trimmed));
        }
        rows.push(row);
        i++;
        break;
      }

      if (ch === ',') {
        const trimmed = current.trim();
        if (trimmed.length > 0) {
          row.push(parseScalar(trimmed));
        }
        current = '';
        i++;
        continue;
      }

      current += ch;
      i++;
    }

    while (i < len && (block[i] === ',' || block[i] === ' ' || block[i] === '\n' || block[i] === '\r')) {
      i++;
    }
  }

  return rows;
}

function parseScalar(token) {
  const t = token.trim();
  if (!t || t.toUpperCase() === 'NULL') return null;
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return t;
}

function normalizeTableName(name) {
  return String(name || '')
    .replace(/[`"]/g, '')
    .trim()
    .toLowerCase();
}

function parseColumnList(colsRaw) {
  const inner = String(colsRaw || '')
    .replace(/^\(/, '')
    .replace(/\)$/, '');
  return inner
    .split(',')
    .map((c) => c.replace(/[`"\s]/g, '').trim())
    .filter(Boolean);
}

/**
 * Extrai INSERTs de um conteudo SQL para uma tabela (nome exato, case-insensitive).
 */
function extractInserts(sqlContent, tableName) {
  const target = normalizeTableName(tableName);
  const results = [];
  const re = /INSERT\s+INTO\s+[`"]?(\w+)[`"]?\s*(\([^)]+\))?\s*VALUES\s*/gi;
  let match;

  while ((match = re.exec(sqlContent)) !== null) {
    const foundTable = normalizeTableName(match[1]);
    if (foundTable !== target) continue;

    const columns = match[2] ? parseColumnList(match[2]) : null;
    const valuesStart = match.index + match[0].length;
    const valuesBlock = extractValuesBlock(sqlContent, valuesStart);
    if (!valuesBlock) continue;

    const rows = parseInsertValuesBlock(valuesBlock);
    for (const values of rows) {
      if (columns && columns.length === values.length) {
        const obj = {};
        columns.forEach((col, idx) => {
          obj[col] = values[idx];
        });
        results.push(obj);
      } else {
        results.push({ __values: values, __columns: columns });
      }
    }

    re.lastIndex = valuesStart + valuesBlock.length;
  }

  return results;
}

function extractValuesBlock(sql, startIndex) {
  let depth = 0;
  let inString = false;
  let stringQuote = null;

  for (let i = startIndex; i < sql.length; i++) {
    const ch = sql[i];

    if (inString) {
      if (ch === '\\' && i + 1 < sql.length) {
        i++;
        continue;
      }
      if (ch === stringQuote) {
        if (sql[i + 1] === stringQuote) {
          i++;
          continue;
        }
        inString = false;
        stringQuote = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      inString = true;
      stringQuote = ch;
      continue;
    }

    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
    } else if (ch === ';' && depth === 0) {
      return sql.slice(startIndex, i);
    }
  }

  if (depth === 0 && startIndex < sql.length) {
    return sql.slice(startIndex);
  }

  return null;
}

module.exports = {
  parseInsertValuesBlock,
  extractInserts,
  normalizeTableName,
  parseScalar,
};
