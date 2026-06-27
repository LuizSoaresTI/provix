/**
 * Provix — Backfill Anatel DICI (etapa 2)
 * Preenche person_type (inferido do CPF/CNPJ) e address_ibge_code (ViaCEP) em clients.
 *
 * Uso:
 *   node scripts/backfill-anatel-dici-clients.js --slug=bflink
 *   node scripts/backfill-anatel-dici-clients.js --slug=superget
 *   node scripts/backfill-anatel-dici-clients.js --all
 */
const { getConnection } = require('./migrations/lib/connection');

const VIACEP_BASE = 'https://viacep.com.br/ws';
const VIACEP_DELAY_MS = 250;
const VIACEP_TIMEOUT_MS = 10000;

const args = process.argv.slice(2);
const targetSlug = args.find((a) => a.startsWith('--slug='))?.split('=')[1];
const runAll = args.includes('--all');

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function normalizeCep(value) {
  const digits = digitsOnly(value);
  return digits.length === 8 ? digits : null;
}

function inferPersonType(docDigits) {
  if (docDigits.length === 11) return 'pf';
  if (docDigits.length === 14) return 'pj';
  return null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function ensureDiciColumns(conn, schema) {
  const [cols] = await conn.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'clients'
       AND COLUMN_NAME IN ('person_type', 'address_ibge_code', 'address_zone')`,
    [schema],
  );
  const found = new Set(cols.map((c) => c.COLUMN_NAME));
  const required = ['person_type', 'address_ibge_code', 'address_zone'];
  const missing = required.filter((c) => !found.has(c));
  if (missing.length) {
    throw new Error(
      `Colunas DICI ausentes em ${schema}.clients: ${missing.join(', ')}. Rode v021 antes.`,
    );
  }
}

async function backfillPersonType(conn, schema) {
  const report = {
    inferredPf: 0,
    inferredPj: 0,
    pending: [],
  };

  const [clients] = await conn.query(
    `SELECT id, name, cpf_cnpj, person_type
     FROM \`${schema}\`.\`clients\`
     WHERE person_type IS NULL`,
  );

  for (const client of clients) {
    const docDigits = digitsOnly(client.cpf_cnpj);
    if (!docDigits) {
      report.pending.push({
        id: client.id,
        name: client.name,
        cpf_cnpj: client.cpf_cnpj,
        reason: 'cpf_cnpj vazio ou ausente',
      });
      continue;
    }

    const personType = inferPersonType(docDigits);
    if (!personType) {
      report.pending.push({
        id: client.id,
        name: client.name,
        cpf_cnpj: client.cpf_cnpj,
        reason: `documento com ${docDigits.length} digitos (esperado 11 ou 14)`,
      });
      continue;
    }

    await conn.query(
      `UPDATE \`${schema}\`.\`clients\` SET person_type = ? WHERE id = ? AND person_type IS NULL`,
      [personType, client.id],
    );

    if (personType === 'pf') report.inferredPf += 1;
    else report.inferredPj += 1;
  }

  return report;
}

async function fetchViaCepIbge(cep) {
  const url = `${VIACEP_BASE}/${cep}/json/`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(VIACEP_TIMEOUT_MS) });
    if (!response.ok) {
      return { ok: false, reason: `HTTP ${response.status}` };
    }
    const data = await response.json();
    if (data.erro) {
      return { ok: false, reason: 'CEP nao encontrado (ViaCEP erro)' };
    }
    const ibge = String(data.ibge || '').trim();
    if (!ibge) {
      return { ok: false, reason: 'resposta sem campo ibge' };
    }
    return { ok: true, ibge };
  } catch (err) {
    return { ok: false, reason: err.message || 'erro desconhecido' };
  }
}

async function backfillIbgeFromViaCep(conn, schema) {
  const report = {
    uniqueCepsConsulted: 0,
    cepsSuccess: 0,
    cepsFailed: 0,
    clientsUpdated: 0,
    failures: [],
  };

  const [clients] = await conn.query(
    `SELECT id, name, address_zip
     FROM \`${schema}\`.\`clients\`
     WHERE address_ibge_code IS NULL
       AND address_zip IS NOT NULL
       AND TRIM(address_zip) != ''`,
  );

  const cepMap = new Map();

  for (const client of clients) {
    const cep = normalizeCep(client.address_zip);
    if (!cep) {
      report.failures.push({
        clientId: client.id,
        clientName: client.name,
        cep: client.address_zip,
        reason: 'CEP invalido (deve ter 8 digitos)',
      });
      continue;
    }
    if (!cepMap.has(cep)) cepMap.set(cep, []);
    cepMap.get(cep).push({ id: client.id, name: client.name, rawCep: client.address_zip });
  }

  const ceps = [...cepMap.keys()];
  report.uniqueCepsConsulted = ceps.length;

  for (let i = 0; i < ceps.length; i++) {
    const cep = ceps[i];
    const clientsForCep = cepMap.get(cep);
    const result = await fetchViaCepIbge(cep);

    if (result.ok) {
      report.cepsSuccess += 1;
      const [updateResult] = await conn.query(
        `UPDATE \`${schema}\`.\`clients\`
         SET address_ibge_code = ?
         WHERE address_ibge_code IS NULL
           AND REPLACE(REPLACE(address_zip, '-', ''), '.', '') = ?`,
        [result.ibge, cep],
      );
      report.clientsUpdated += updateResult.affectedRows || 0;
    } else {
      report.cepsFailed += 1;
      for (const c of clientsForCep) {
        report.failures.push({
          clientId: c.id,
          clientName: c.name,
          cep: c.rawCep,
          reason: result.reason,
        });
      }
    }

    if (i < ceps.length - 1) {
      await sleep(VIACEP_DELAY_MS);
    }
  }

  return report;
}

function printReport(slug, personReport, ibgeReport) {
  const inferredTotal = personReport.inferredPf + personReport.inferredPj;

  console.log(`\n========== RELATORIO — ${slug} ==========`);
  console.log('\n--- person_type ---');
  console.log(`Inferidos (pf):     ${personReport.inferredPf}`);
  console.log(`Inferidos (pj):     ${personReport.inferredPj}`);
  console.log(`Total inferidos:    ${inferredTotal}`);
  console.log(`Pendentes:          ${personReport.pending.length}`);

  if (personReport.pending.length) {
    console.log('\nPendentes person_type:');
    for (const p of personReport.pending) {
      console.log(`  - id=${p.id} | ${p.name} | doc=${p.cpf_cnpj || '(vazio)'} | ${p.reason}`);
    }
  }

  console.log('\n--- address_ibge_code (ViaCEP) ---');
  console.log(`CEPs unicos consultados: ${ibgeReport.uniqueCepsConsulted}`);
  console.log(`CEPs com sucesso:        ${ibgeReport.cepsSuccess}`);
  console.log(`CEPs com falha:          ${ibgeReport.cepsFailed}`);
  console.log(`Clientes atualizados:    ${ibgeReport.clientsUpdated}`);

  if (ibgeReport.failures.length) {
    console.log('\nPendentes IBGE:');
    for (const f of ibgeReport.failures) {
      console.log(`  - id=${f.clientId} | ${f.clientName} | cep=${f.cep} | ${f.reason}`);
    }
  }

  console.log('\n--- address_zone ---');
  console.log('Nao preenchido nesta etapa (classificacao manual posterior).');
  console.log('========================================\n');

  return {
    slug,
    personType: {
      inferredPf: personReport.inferredPf,
      inferredPj: personReport.inferredPj,
      inferredTotal,
      pending: personReport.pending,
    },
    ibge: {
      uniqueCepsConsulted: ibgeReport.uniqueCepsConsulted,
      cepsSuccess: ibgeReport.cepsSuccess,
      cepsFailed: ibgeReport.cepsFailed,
      clientsUpdated: ibgeReport.clientsUpdated,
      failures: ibgeReport.failures,
    },
  };
}

async function processSlug(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`\nProcessando: ${schema}`);

  await ensureDiciColumns(conn, schema);

  const personReport = await backfillPersonType(conn, schema);
  const ibgeReport = await backfillIbgeFromViaCep(conn, schema);

  return printReport(slug, personReport, ibgeReport);
}

async function run() {
  let slugs = [];

  if (targetSlug) {
    slugs = [targetSlug];
  } else if (runAll) {
    const conn = await getConnection();
    const [providers] = await conn.query(
      "SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')",
    );
    await conn.end();
    slugs = providers.map((p) => p.slug);
  } else {
    console.log('Uso: node scripts/backfill-anatel-dici-clients.js --slug=bflink | --all');
    process.exit(1);
  }

  const conn = await getConnection();
  const allReports = [];

  try {
    for (const slug of slugs) {
      try {
        const report = await processSlug(conn, slug);
        allReports.push(report);
      } catch (err) {
        console.error(`ERRO em ${slug}: ${err.message}`);
        allReports.push({ slug, error: err.message });
      }
    }
  } finally {
    await conn.end();
  }

  console.log('Backfill Anatel DICI concluido.');
  return allReports;
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
