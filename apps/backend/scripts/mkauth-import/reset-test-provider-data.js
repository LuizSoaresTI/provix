#!/usr/bin/env node
/**
 * Limpa dados importados de um provedor de teste (mantem schema e usuario admin).
 * Uso: node scripts/mkauth-import/reset-test-provider-data.js --slug=mkauth-import-test
 */
const { getConnection } = require('../migrations/lib/connection');

async function main() {
  const slugArg = process.argv.find((a) => a.startsWith('--slug='));
  const slug = slugArg ? slugArg.split('=')[1] : 'mkauth-import-test';
  const schema = `provix_isp_${slug}`;

  const conn = await getConnection();
  try {
    const [prov] = await conn.query(`SELECT id FROM provix_core.providers WHERE slug = ?`, [slug]);
    if (!prov.length) {
      throw new Error(`Provedor "${slug}" nao encontrado`);
    }

    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    const tables = ['invoices', 'contracts', 'clients', 'service_plans', 'nas', 'pops'];
    for (const table of tables) {
      await conn.query(`DELETE FROM \`${schema}\`.\`${table}\``);
      console.log(`  Limpou ${schema}.${table}`);
    }
    await conn.query(`DELETE FROM \`${schema}\`.\`mkauth_import_entities\``).catch(() => {});
    await conn.query(`DELETE FROM \`${schema}\`.\`mkauth_import_batches\``).catch(() => {});
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');

    console.log(`Provedor "${slug}" resetado (dados removidos, schema mantido).`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('ERRO:', err.message);
  process.exit(1);
});
