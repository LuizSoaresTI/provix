#!/usr/bin/env node
/**
 * Modo previa — nao grava dados no schema do provedor.
 *
 * Uso:
 *   node scripts/mkauth-import/run-preview.js --dir=/caminho/sql --slug=meuisp
 *   node scripts/mkauth-import/run-preview.js --dir=... --slug=... --out=preview-result.json
 */
const path = require('path');
const fs = require('fs');
const { runPreview } = require('./import-service');

function parseArgs(argv) {
  const args = {};
  for (const a of argv) {
    if (a.startsWith('--dir=')) args.dir = a.split('=').slice(1).join('=');
    if (a.startsWith('--slug=')) args.slug = a.split('=').slice(1).join('=');
    if (a.startsWith('--out=')) args.out = a.split('=').slice(1).join('=');
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.dir || !args.slug) {
    console.error('Uso: node run-preview.js --dir=<pasta_sql> --slug=<slug_provedor> [--out=preview-result.json]');
    process.exit(1);
  }

  const dir = path.resolve(args.dir);
  if (!fs.existsSync(dir)) {
    console.error(`Diretorio nao encontrado: ${dir}`);
    process.exit(1);
  }

  const preview = await runPreview({ dir, slug: args.slug });

  const outPath = path.resolve(args.out || path.join(dir, 'preview-result.json'));
  const publicPreview = {
    ...preview,
    data: undefined,
    indexes: undefined,
  };
  fs.writeFileSync(outPath, JSON.stringify(preview, null, 2), 'utf8');
  fs.writeFileSync(outPath.replace(/\.json$/, '.summary.json'), JSON.stringify(publicPreview, null, 2), 'utf8');

  console.log('=== MK-Auth Import — PREVIA ===');
  console.log(`Slug: ${args.slug}`);
  console.log(`Diretorio: ${dir}`);
  console.log(`Arquivo completo: ${outPath}`);
  console.log('');
  console.log('Contagens:');
  console.log(JSON.stringify(preview.counts, null, 2));
  console.log('');
  console.log('Faturas por status:', preview.invoices_by_status);
  console.log('Planos para revisao:', preview.plans_for_review.length);
  console.log('Clientes sem NAS:', preview.clients_without_nas.length);
  console.log('Clientes sem plano:', preview.clients_without_plan.length);
  if (preview.parse_errors?.length) {
    console.log('Erros de parsing:', preview.parse_errors.length);
  }
  if (preview.existing_counts) {
    console.log('Contagens atuais no provedor:', preview.existing_counts);
  }
}

main().catch((err) => {
  console.error('ERRO:', err.message);
  process.exit(1);
});
