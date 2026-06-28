#!/usr/bin/env node
/**
 * Auditoria proativa dos parsers SQL MK-Auth (CREATE TABLE + INSERT posicional).
 */
const { parseAllAsync, findSqlFile, readSqlFile } = require('./parser');
const { buildPreviewModel } = require('./mapper');
const { extractInserts, extractCreateTableColumns } = require('./sql-parse.util');

const ROOT =
  process.argv[2] ||
  '/tmp/mkauth-import/885df7b2-2ab2-4ee2-826b-205847c5fd7c/sql';

function auditTable(tableKey) {
  const file = findSqlFile(ROOT, [`${tableKey}.sql`]);
  const content = readSqlFile(file);
  const schema = extractCreateTableColumns(content, tableKey);
  const withSchema = extractInserts(content, tableKey, schema);
  const unmapped = withSchema.filter((r) => r.__values).length;
  return {
    file,
    schemaCols: schema?.length ?? 0,
    rows: withSchema.length,
    unmapped,
    sample: withSchema[0] || null,
  };
}

async function main() {
  console.log('=== TAREFA 1: radcheck ===');
  const rc = auditTable('radcheck');
  const parsed = await parseAllAsync(ROOT);
  const pwdEntries = [...parsed.radcheck.passwords.entries()];
  const passwordsFilled = pwdEntries.filter(([, v]) => v != null && String(v).trim().length > 0);
  const sampleUser = passwordsFilled[0]?.[0] || pwdEntries[0]?.[0];
  const sampleLen = sampleUser ? String(parsed.radcheck.passwords.get(sampleUser) || '').length : 0;
  console.log(
    JSON.stringify(
      {
        rows: rc.rows,
        schemaCols: rc.schemaCols,
        unmapped: rc.unmapped,
        passwordsMapSize: parsed.radcheck.passwords.size,
        withPasswordFilled: passwordsFilled.length,
        sampleUsername: sampleUser,
        samplePasswordLen: sampleLen,
        sampleHasPassword: sampleLen > 0,
        firstRowKeys: rc.sample ? Object.keys(rc.sample).slice(0, 8) : [],
        firstRowAttribute: rc.sample?.attribute,
      },
      null,
      2,
    ),
  );

  console.log('\n=== TAREFA 2: radusergroup ===');
  const rug = auditTable('radusergroup');
  const groups = [...parsed.radusergroup.entries()];
  const validGroups = groups.filter(([u, g]) => u && g != null && String(g).trim());
  console.log(
    JSON.stringify(
      {
        rows: rug.rows,
        schemaCols: rug.schemaCols,
        unmapped: rug.unmapped,
        mapSize: groups.length,
        validUsernameGroupname: validGroups.length,
        sample: validGroups.slice(0, 3).map(([u, g]) => ({ username: u, groupname: g })),
        undefinedGroupname: groups.filter(([, g]) => g == null || g === undefined).length,
      },
      null,
      2,
    ),
  );

  console.log('\n=== TAREFA 3: nas ===');
  const nasAudit = auditTable('nas');
  console.log(
    JSON.stringify(
      {
        rows: nasAudit.rows,
        schemaCols: nasAudit.schemaCols,
        unmapped: nasAudit.unmapped,
        nasRecords: parsed.nas.map((n) => ({
          id: n.id,
          nasname: n.nasname,
          shortname: n.shortname,
          description: n.description,
          nasnameOk: Boolean(n.nasname),
          shortnameOk: Boolean(n.shortname),
        })),
      },
      null,
      2,
    ),
  );

  console.log('\n=== TAREFA 4: structural ===');
  console.log(
    JSON.stringify(
      {
        parseTable_tables: ['nas', 'sis_plano', 'sis_cliente', 'radcheck', 'radusergroup', 'sis_lanc'],
        parseTable_uses: 'extractCreateTableColumns + extractInserts(content, table, schema)',
        radacct_uses: 'readSchemaHeader + extractInserts(chunk, radacct, schema)',
        all_via_sql_parse_util: true,
      },
      null,
      2,
    ),
  );

  console.log('\n=== TAREFA 5: PPPoE credentials ===');
  const preview = buildPreviewModel(parsed);
  const contracts = preview.data.contracts;
  const withLogin = contracts.filter((c) => c.pppoe_username);
  const withPassword = contracts.filter(
    (c) => c.pppoe_password && String(c.pppoe_password).trim().length > 0,
  );
  const withBoth = contracts.filter(
    (c) => c.pppoe_username && c.pppoe_password && String(c.pppoe_password).trim().length > 0,
  );
  console.log(
    JSON.stringify(
      {
        clients_mapped: preview.counts.clients_mapped,
        contracts_with_username: withLogin.length,
        contracts_with_password: withPassword.length,
        contracts_with_both: withBoth.length,
        without_password: contracts.length - withPassword.length,
        sample: withBoth.slice(0, 3).map((c) => ({
          login: c.pppoe_username,
          passwordLen: String(c.pppoe_password).length,
        })),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
