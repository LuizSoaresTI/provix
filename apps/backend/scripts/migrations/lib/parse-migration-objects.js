const fs = require('fs');
const path = require('path');

const MIGRATIONS_DIR = path.join(__dirname, '..');

function templateScope(src) {
  if (/const (?:schema|SCHEMA) = 'provix_radius'/.test(src)) return 'radius';
  if (/const (?:schema|SCHEMA) = 'provix_core'/.test(src)) return 'core';
  return 'isp';
}

function scopeOf(token, src) {
  if (token === 'provix_core') return 'core';
  if (token === 'provix_radius') return 'radius';
  if (token === '${schema}' || token === '${SCHEMA}') return templateScope(src);
  return 'isp';
}

function parseSource(file, src) {
  const version = (src.match(/const VERSION = '(v\d+)'/) || file.match(/^(v\d+)/))[1];
  const checks = [];
  let current = null;
  const lines = src.split('\n');
  const ident = 'provix_core|provix_radius|\\$\\{schema\\}|\\$\\{SCHEMA\\}';
  const tableRe = new RegExp(
    '(?:ALTER TABLE|CREATE TABLE(?: IF NOT EXISTS)?)\\s+\\\\`(' + ident + ')\\\\`\\.\\\\`([a-z0-9_]+)\\\\`',
  );
  const createRe = new RegExp(
    'CREATE TABLE(?: IF NOT EXISTS)?\\s+\\\\`(' + ident + ')\\\\`\\.\\\\`([a-z0-9_]+)\\\\`',
  );
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const tm = line.match(tableRe);
    if (tm) current = { scope: scopeOf(tm[1], src), table: tm[2] };
    const cm = line.match(createRe);
    if (cm) checks.push({ kind: 'table', scope: scopeOf(cm[1], src), table: cm[2] });
    const col = line.match(/ADD COLUMN(?: IF NOT EXISTS)?\s+\\`([a-z0-9_]+)\\`/);
    const colRaw = line.match(/ADD COLUMN(?: IF NOT EXISTS)?\s+`([a-z0-9_]+)`/);
    const columnName = (col && col[1]) || (colRaw && colRaw[1]);
    if (columnName && current) {
      checks.push({ kind: 'column', scope: current.scope, table: current.table, column: columnName });
      const enumMatch = line.match(/ENUM\(([^)]*)\)/i);
      if (enumMatch) {
        const tokens = [...enumMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
        if (tokens.length) {
          checks.push({
            kind: 'enum',
            scope: current.scope,
            table: current.table,
            column: columnName,
            tokens,
          });
        }
      }
    }
    const idx =
      line.match(/ADD (?:UNIQUE )?(?:INDEX|KEY)(?: IF NOT EXISTS)?\s+\\`([a-z0-9_]+)\\`/) ||
      line.match(/ADD (?:UNIQUE )?(?:INDEX|KEY)(?: IF NOT EXISTS)?\s+`([a-z0-9_]+)`/);
    if (idx && current) checks.push({ kind: 'index', scope: current.scope, table: current.table, index: idx[1] });
    const fk = line.match(/ADD CONSTRAINT\s+\\`([a-z0-9_]+)\\`/) || line.match(/ADD CONSTRAINT\s+`([a-z0-9_]+)`/);
    if (fk && current) checks.push({ kind: 'index', scope: current.scope, table: current.table, index: fk[1] });
    const mod = line.match(/MODIFY(?: COLUMN)?\s+\\`([a-z0-9_]+)\\`/) || line.match(/MODIFY(?: COLUMN)?\s+`([a-z0-9_]+)`/);
    if (mod && current) {
      const window = lines.slice(i, i + 12).join('\n');
      const en = window.match(/ENUM\(([^)]*)\)/i);
      if (en) {
        const tokens = [...en[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
        checks.push({ kind: 'enum', scope: current.scope, table: current.table, column: mod[1], tokens });
      } else if (/LONGTEXT/i.test(window)) {
        checks.push({ kind: 'type', scope: current.scope, table: current.table, column: mod[1], type: 'longtext' });
      } else if (/\bTEXT\b/.test(window)) {
        checks.push({ kind: 'type', scope: current.scope, table: current.table, column: mod[1], type: 'text' });
      } else if (/CHAR\(36\)/i.test(window)) {
        checks.push({ kind: 'type', scope: current.scope, table: current.table, column: mod[1], type: 'char(36)' });
      } else if (/VARCHAR\(255\)/i.test(window)) {
        checks.push({ kind: 'type', scope: current.scope, table: current.table, column: mod[1], type: 'varchar(255)' });
      } else if (/NULL/.test(window) && /saas_plan_id|provider_slug/.test(mod[1])) {
        checks.push({ kind: 'nullable', scope: current.scope, table: current.table, column: mod[1] });
      }
    }
  }
  if (!checks.some((c) => c.kind === 'column')) {
    const names = [...src.matchAll(/name:\s*'([a-z0-9_]+)'/g)].map((m) => m[1]);
    const tableConst = src.match(/const table = '([a-z0-9_]+)'/);
    const alterTables = [
      ...src.matchAll(/\\`(provix_core|provix_radius|\$\{schema\}|\$\{SCHEMA\})\\`\.\\`([a-z0-9_]+)\\`/g),
    ];
    if (names.length && (tableConst || alterTables.length)) {
      const table = tableConst ? tableConst[1] : alterTables[0][2];
      const scope = tableConst ? templateScope(src) : scopeOf(alterTables[0][1], src);
      for (const name of names) checks.push({ kind: 'column', scope, table, column: name });
    }
  }
  const targetEnum = src.match(/const TARGET_ENUM = "ENUM\(([^)]*)\)"/);
  if (targetEnum) {
    const tokens = [...targetEnum[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const seenEnum = new Set(checks.filter((c) => c.kind === 'enum').map((c) => c.table + '.' + c.column));
    for (const check of checks.filter((c) => c.kind === 'column' && c.column === 'gateway')) {
      if (!seenEnum.has(check.table + '.' + check.column)) {
        checks.push({ kind: 'enum', scope: check.scope, table: check.table, column: 'gateway', tokens });
      }
    }
    if (!checks.some((c) => c.kind === 'enum')) {
      for (const table of ['contracts', 'invoices']) {
        checks.push({ kind: 'enum', scope: 'isp', table, column: 'gateway', tokens });
      }
    }
  }
  const columnSql = src.match(/const COLUMN_SQL =\s*\n?\s*[`'"]`?([a-z0-9_]+)`?/);
  if (columnSql && !checks.some((c) => c.column === columnSql[1])) {
    const alter = src.match(/\\`\$\{schema\}\\`\.\\`([a-z0-9_]+)\\`/);
    if (alter) checks.push({ kind: 'column', scope: 'isp', table: alter[1], column: columnSql[1] });
  }
  const seen = new Set();
  const objects = [];
  for (const check of checks) {
    const key = JSON.stringify(check);
    if (seen.has(key)) continue;
    seen.add(key);
    objects.push(check);
  }
  const scopes = [...new Set(objects.map((c) => c.scope))];
  return {
    version,
    file,
    scope: scopes.length ? scopes.join('+') : 'dml',
    dml: objects.length === 0,
    objects,
  };
}

function parseAllMigrations(dir = MIGRATIONS_DIR) {
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^v\d+/.test(f) && f.endsWith('.js'))
    .sort();
  const parsed = files.map((file) => parseSource(file, fs.readFileSync(path.join(dir, file), 'utf8')));
  const createSrc = fs.readFileSync(path.join(dir, 'lib', 'create-schema.js'), 'utf8');
  const createTables = [
    ...createSrc.matchAll(/CREATE TABLE IF NOT EXISTS \\`\$\{schema\}\\`\.\\`([a-z0-9_]+)\\`/g),
  ].map((m) => m[1]);
  const laterTables = new Set(
    parsed
      .filter((p) => p.version !== 'v001')
      .flatMap((p) => p.objects.filter((c) => c.kind === 'table' && c.scope === 'isp').map((c) => c.table)),
  );
  const v001 = parsed.find((p) => p.version === 'v001');
  for (const table of createTables) {
    if (!laterTables.has(table)) v001.objects.push({ kind: 'table', scope: 'isp', table });
  }
  v001.dml = false;
  v001.scope = 'isp';
  const v032 = parsed.find((p) => p.version === 'v032');
  if (v032 && !v032.objects.some((c) => c.table === 'mkauth_import_batches')) {
    v032.objects.push(
      { kind: 'table', scope: 'isp', table: 'mkauth_import_batches' },
      { kind: 'table', scope: 'isp', table: 'mkauth_import_entities' },
    );
    v032.dml = false;
    v032.scope = 'isp';
  }
  return parsed;
}

module.exports = { parseAllMigrations, parseSource, MIGRATIONS_DIR };
