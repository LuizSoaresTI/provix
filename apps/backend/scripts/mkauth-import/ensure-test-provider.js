#!/usr/bin/env node
/**
 * Cria provedor vazio para testes de importacao MK-Auth (descartavel).
 * Uso: node scripts/mkauth-import/ensure-test-provider.js --slug=mkauth-import-test
 */
const { execFile } = require('child_process');
const { promisify } = require('util');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { getConnection } = require('../migrations/lib/connection');

const execFileAsync = promisify(execFile);

async function runMigrationScript(scriptRelativePath, slug, extraEnv = {}) {
  const scriptPath = path.join(process.cwd(), scriptRelativePath);
  await execFileAsync(process.execPath, [scriptPath, `--slug=${slug}`], {
    cwd: process.cwd(),
    timeout: 180000,
    env: { ...process.env, ...extraEnv },
  });
}

async function main() {
  const slugArg = process.argv.find((a) => a.startsWith('--slug='));
  const slug = slugArg ? slugArg.split('=')[1] : 'mkauth-import-test';
  const adminPassword = 'Test@MkAuth2026';

  const conn = await getConnection();
  try {
    const [existing] = await conn.query(`SELECT id FROM provix_core.providers WHERE slug = ?`, [slug]);
    if (existing.length) {
      console.log(`Provedor "${slug}" ja existe (id=${existing[0].id}). Nada a fazer.`);
      return;
    }

    const schemaName = `provix_isp_${slug}`;
    const [schemaRows] = await conn.query(
      `SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?`,
      [schemaName],
    );
    const schemaExists = schemaRows.length > 0;

    if (!schemaExists) {
      console.log(`Criando schema ${schemaName}...`);
      await runMigrationScript('scripts/migrations/v001_schema_base.js', slug, {
        PROVIX_ADMIN_PASSWORD: adminPassword,
      });

      const [released] = await conn.query(`
        SELECT version, script_path FROM provix_core.schema_migration_versions
        WHERE status = 'released' AND version != 'v001'
        ORDER BY version ASC
      `);

      for (const row of released) {
        console.log(`Aplicando ${row.version}...`);
        await runMigrationScript(row.script_path, slug);
      }
    } else {
      console.log(`Schema ${schemaName} ja existe; registrando apenas o provedor em provix_core.`);
    }

    const [saasRows] = await conn.query(
      `SELECT id FROM provix_core.saas_plans WHERE name = 'Starter' LIMIT 1`,
    );
    const saasPlanId = saasRows[0]?.id;
    if (!saasPlanId) {
      throw new Error('saas_plans Starter nao encontrado em provix_core');
    }

    const providerId = uuidv4();
    const testCnpj = `99${String(Date.now()).slice(-12)}`.slice(0, 14);

    await conn.query(
      `INSERT INTO provix_core.providers
        (id, saas_plan_id, company_name, slug, cnpj, email, db_schema, status, timezone, currency, trial_ends_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'trial', 'America/Fortaleza', 'BRL', DATE_ADD(NOW(), INTERVAL 15 DAY))`,
      [
        providerId,
        saasPlanId,
        `Teste MK-Auth ${slug}`,
        slug,
        testCnpj,
        `admin@${slug}.local`,
        `provix_isp_${slug}`,
      ],
    );

    console.log('');
    console.log('Provedor de teste criado.');
    console.log(`Slug: ${slug}`);
    console.log(`Login admin: admin.${slug}`);
    console.log(`Senha admin: ${adminPassword}`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('ERRO:', err.message);
  process.exit(1);
});
