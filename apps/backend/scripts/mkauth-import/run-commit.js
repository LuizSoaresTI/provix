#!/usr/bin/env node
/**
 * Modo commit — grava no schema provix_isp_{slug}.
 *
 * Uso:
 *   node scripts/mkauth-import/run-commit.js --dir=/caminho/sql --slug=meuisp
 *   node scripts/mkauth-import/run-commit.js --dir=... --slug=... --aprovar-planos=PLANO1,PLANO2
 *   node scripts/mkauth-import/run-commit.js --dir=... --slug=... --forcar
 *   node scripts/mkauth-import/run-commit.js --slug=... --preview-file=preview-result.json
 */
const path = require('path');
const fs = require('fs');
const { runCommit } = require('./import-service');

function parseArgs(argv) {
  const args = { approvedPlans: [], force: false };
  for (const a of argv) {
    if (a.startsWith('--dir=')) args.dir = a.split('=').slice(1).join('=');
    if (a.startsWith('--slug=')) args.slug = a.split('=').slice(1).join('=');
    if (a.startsWith('--aprovar-planos=')) {
      args.approvedPlans = a
        .split('=')
        .slice(1)
        .join('=')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    if (a.startsWith('--preview-file=')) args.previewFile = a.split('=').slice(1).join('=');
    if (a === '--forcar') args.force = true;
    if (a === '--confirmar-dados-manuais') args.confirmManualData = true;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.slug || (!args.dir && !args.previewFile)) {
    console.error(
      'Uso: node run-commit.js --dir=<pasta_sql> --slug=<slug> [--aprovar-planos=a,b] [--forcar] [--preview-file=...]',
    );
    process.exit(1);
  }

  if (args.dir) {
    const dir = path.resolve(args.dir);
    if (!fs.existsSync(dir)) {
      console.error(`Diretorio nao encontrado: ${dir}`);
      process.exit(1);
    }
  }

  const result = await runCommit({
    dir: args.dir,
    slug: args.slug,
    previewFile: args.previewFile,
    approvedPlans: args.approvedPlans,
    force: args.force,
    confirmManualData: args.confirmManualData,
  });

  console.log('=== MK-Auth Import — COMMIT ===');
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error('ERRO:', err.message);
  process.exit(1);
});
