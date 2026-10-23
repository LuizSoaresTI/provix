/**
 * Concede DML do usuario da aplicacao no schema recem-criado.
 * O usuario de provisionamento precisa de GRANT OPTION.
 *
 * USO: node scripts/migrations/lib/grant-app-access.js --slug=novoisp
 */
const { getConnection } = require('./connection');

const APP_USER = 'provix_app';
const APP_HOSTS = ['10.10.10.1', '10.10.10.3'];

const slug = process.argv
  .slice(2)
  .find((arg) => arg.startsWith('--slug='))
  ?.split('=')[1];

if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
  console.error('Slug invalido. Uso: --slug=novoisp');
  process.exit(1);
}

async function run() {
  const schema = `provix_isp_${slug}`;
  const conn = await getConnection();
  try {
    for (const host of APP_HOSTS) {
      await conn.query(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON \`${schema}\`.* TO '${APP_USER}'@'${host}'`,
      );
      console.log(`OK: ${APP_USER}@${host} em ${schema}`);
    }
  } finally {
    await conn.end();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
