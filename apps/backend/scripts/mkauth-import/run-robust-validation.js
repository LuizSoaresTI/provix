#!/usr/bin/env node
/**
 * Valida os 5 cenarios robustos da importacao MK-Auth.
 * Uso: node scripts/mkauth-import/run-robust-validation.js --slug=mkauth-import-test
 */
const path = require('path');
const fs = require('fs');
const { performance } = require('perf_hooks');
const { execFileSync } = require('child_process');
const { parseAllAsync } = require('./parser');
const { buildPreviewModel } = require('./mapper');
const { runPreview, runCommit } = require('./import-service');

const FIXTURES_DIR = path.join(__dirname, 'test-fixtures-robust');

function memMb() {
  return Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
}

function parseArgs(argv) {
  const args = { slug: 'mkauth-import-test', skipCommit: false };
  for (const a of argv) {
    if (a.startsWith('--slug=')) args.slug = a.split('=').slice(1).join('=');
    if (a === '--skip-commit') args.skipCommit = true;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const radacctFile = path.join(FIXTURES_DIR, 'radacct.sql');
  if (!fs.existsSync(radacctFile)) {
    execFileSync(process.execPath, [path.join(__dirname, 'generate-robust-radacct.js'), '--lines=50000'], {
      stdio: 'inherit',
    });
  }
  const memStart = memMb();
  let memPeak = memStart;
  const memInterval = setInterval(() => {
    const m = memMb();
    if (m > memPeak) memPeak = m;
  }, 50);

  const parseStart = performance.now();
  const parsed = await parseAllAsync(FIXTURES_DIR);
  const parseMs = Math.round(performance.now() - parseStart);
  clearInterval(memInterval);
  const memAfterParse = memMb();

  const preview = buildPreviewModel(parsed);
  preview.slug = args.slug;

  const multinasContract = preview.data.contracts.find((c) => c.mk_login === 'syn_multinas');
  const semRadacctContract = preview.data.contracts.find((c) => c.mk_login === 'syn_sem_radacct');
  const suspeitoPlan = preview.data.plans.find((p) => p.name === 'ALUGUEL_CASA');
  const suspeitoClient = preview.clients_without_plan.find(
    (c) => c.login === 'syn_plano_suspeito' || c.plano === 'ALUGUEL_CASA',
  );

  const scenario1 = {
    ok: multinasContract?.nas_key === '192.168.20.1',
    expected_nas_ip: '192.168.20.1',
    resolved_nas_key: multinasContract?.nas_key ?? null,
    needs_nas_review: multinasContract?.needs_nas_review ?? null,
    radacct_session: parsed.radacct.get('syn_multinas')?.nasipaddress ?? null,
  };

  const scenario2 = {
    ok:
      Boolean(suspeitoPlan?.review) &&
      preview.plans_for_review.some((p) => p.name === 'ALUGUEL_CASA') &&
      preview.counts.plans_importable < preview.counts.plans_total,
    plan_review: suspeitoPlan?.review ?? null,
    plan_review_reason: suspeitoPlan?.review_reason ?? null,
    plans_for_review_count: preview.plans_for_review.length,
    plans_importable: preview.counts.plans_importable,
    client_with_suspeito_plan_skipped: Boolean(suspeitoClient),
  };

  const scenario3 = {
    ok: parsed.radacct.size >= 2 && parseMs < 120000,
    radacct_unique_users: parsed.radacct.size,
    parse_time_ms: parseMs,
    mem_start_mb: memStart,
    mem_after_parse_mb: memAfterParse,
    mem_peak_mb: memPeak,
    parse_errors_count: (parsed.parseErrors || []).length,
  };

  const scenario4 = {
    ok:
      semRadacctContract != null &&
      semRadacctContract.nas_key == null &&
      semRadacctContract.needs_nas_review === true,
    login: 'syn_sem_radacct',
    nas_key: semRadacctContract?.nas_key ?? null,
    pop_key: semRadacctContract?.pop_key ?? null,
    needs_nas_review: semRadacctContract?.needs_nas_review ?? null,
    in_clients_without_nas: preview.clients_without_nas.some((c) => c.login === 'syn_sem_radacct'),
  };

  const malformedErrors = (parsed.parseErrors || []).filter(
    (e) => /malformad|nas|parse|linha/i.test(e) || true,
  );
  const scenario5 = {
    ok: (parsed.parseErrors || []).length > 0 && preview.counts.clients_mapped >= 3,
    parse_errors: parsed.parseErrors || [],
    clients_still_mapped: preview.counts.clients_mapped,
    nas_still_mapped: preview.counts.nas_mapped,
  };

  let commitResult = null;
  if (!args.skipCommit) {
    commitResult = await runCommit({
      dir: FIXTURES_DIR,
      slug: args.slug,
      previewFile: null,
      approvedPlans: [],
      force: false,
    });

    const plansInDb = commitResult.after_counts.service_plans;
    scenario2.commit_ok = plansInDb === preview.counts.plans_importable;
    scenario2.commit_plans_in_db = plansInDb;
    scenario2.ok = scenario2.ok && scenario2.commit_ok;
  }

  const report = {
    slug: args.slug,
    fixtures_dir: FIXTURES_DIR,
    preview_counts: preview.counts,
    scenarios: {
      '1_multi_nas_mais_recente': scenario1,
      '2_plano_suspeito_revisao': scenario2,
      '3_streaming_radacct_grande': scenario3,
      '4_cliente_sem_radacct': scenario4,
      '5_linha_malformada_tolerante': scenario5,
    },
    commit: commitResult,
  };

  console.log(JSON.stringify(report, null, 2));

  const allOk = Object.values(report.scenarios).every((s) => s.ok);
  process.exit(allOk ? 0 : 1);
}

main().catch((err) => {
  console.error('ERRO:', err.message);
  process.exit(1);
});
