const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');

function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) {
    throw new Error('DB_PASS nao definido — configure apps/backend/.env antes de rodar este script');
  }
  const env = Object.fromEntries(
    fs
      .readFileSync(envPath, 'utf8')
      .split('\n')
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i), l.slice(i + 1)];
      }),
  );
  if (!env.DB_PASS) {
    throw new Error('DB_PASS nao definido — configure apps/backend/.env antes de rodar este script');
  }
  return env;
}

const NEW_TABLE_SQL = (schema) => `
  CREATE TABLE IF NOT EXISTS \`${schema}\`.\`isp_users\` (
    \`id\`              CHAR(36) NOT NULL,
    \`name\`            VARCHAR(150) NOT NULL,
    \`cpf\`             VARCHAR(14) NULL,
    \`email\`           VARCHAR(150) NOT NULL,
    \`phone\`           VARCHAR(20) NULL,
    \`zip_code\`        VARCHAR(9) NULL,
    \`address\`         VARCHAR(255) NULL,
    \`address_number\`  VARCHAR(10) NULL,
    \`neighborhood\`    VARCHAR(100) NULL,
    \`city\`            VARCHAR(100) NULL,
    \`state\`           CHAR(2) NULL,
    \`role\`            VARCHAR(30) NOT NULL DEFAULT 'attendant',
    \`job_title\`       VARCHAR(100) NULL,
    \`login\`           VARCHAR(100) NOT NULL,
    \`password_hash\`   VARCHAR(255) NOT NULL,
    \`permissions\`     JSON NULL,
    \`active\`          TINYINT(1) NOT NULL DEFAULT 1,
    \`is_active\`       TINYINT(1) NOT NULL DEFAULT 1,
    \`avatar_url\`      VARCHAR(500) NULL,
    \`last_login_at\`   DATETIME NULL,
    \`created_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    \`updated_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`uq_login\` (\`login\`),
    UNIQUE KEY \`uq_email\` (\`email\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`;

async function columnExists(conn, schema, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS c FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [schema, table, column],
  );
  return rows[0].c > 0;
}

async function addColumn(conn, schema, sql) {
  try {
    await conn.query(`ALTER TABLE \`${schema}\`.isp_users ${sql}`);
  } catch (err) {
    if (!err.message.includes('Duplicate column')) {
      throw err;
    }
  }
}

async function evolveTable(conn, schema) {
  const alters = [
    ['cpf', 'ADD COLUMN `cpf` VARCHAR(14) NULL'],
    ['phone', 'ADD COLUMN `phone` VARCHAR(20) NULL'],
    ['zip_code', 'ADD COLUMN `zip_code` VARCHAR(9) NULL'],
    ['address', 'ADD COLUMN `address` VARCHAR(255) NULL'],
    ['address_number', 'ADD COLUMN `address_number` VARCHAR(10) NULL'],
    ['neighborhood', 'ADD COLUMN `neighborhood` VARCHAR(100) NULL'],
    ['city', 'ADD COLUMN `city` VARCHAR(100) NULL'],
    ['state', 'ADD COLUMN `state` CHAR(2) NULL'],
    ['job_title', 'ADD COLUMN `job_title` VARCHAR(100) NULL'],
    ['login', 'ADD COLUMN `login` VARCHAR(100) NULL'],
    ['permissions', 'ADD COLUMN `permissions` JSON NULL'],
    ['active', 'ADD COLUMN `active` TINYINT(1) NOT NULL DEFAULT 1'],
  ];

  for (const [col, stmt] of alters) {
    if (!(await columnExists(conn, schema, 'isp_users', col))) {
      await addColumn(conn, schema, stmt);
    }
  }

  await conn.query(`
    UPDATE \`${schema}\`.isp_users
    SET active = is_active
    WHERE active IS NULL OR (active = 1 AND is_active = 0)
  `);

  await conn.query(`
    UPDATE \`${schema}\`.isp_users
    SET login = LOWER(REPLACE(SUBSTRING_INDEX(email, '@', 1), ' ', '.'))
    WHERE login IS NULL OR login = ''
  `);

  await conn.query(`
    UPDATE \`${schema}\`.isp_users SET role = 'attendant' WHERE role = 'operator'
  `);
  await conn.query(`
    UPDATE \`${schema}\`.isp_users SET role = 'attendant' WHERE role = 'support'
  `);
  await conn.query(`
    UPDATE \`${schema}\`.isp_users SET role = 'admin' WHERE role = 'admin'
  `);
}

async function run() {
  const env = loadEnv();
  const conn = await mysql.createConnection({
    host: env.DB_HOST || 'localhost',
    port: +(env.DB_PORT || 3306),
    user: env.DB_USER,
    password: env.DB_PASS,
    database: env.DB_NAME || 'provix_core',
    multipleStatements: true,
  });

  const [providers] = await conn.query(
    "SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')",
  );

  for (const provider of providers) {
    const slug = provider.slug;
    const schema = `provix_isp_${slug}`;
    console.log(`→ Migrando schema: ${schema}`);

    try {
      const [tables] = await conn.query(
        `SELECT COUNT(*) AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'isp_users'`,
        [schema],
      );

      if (tables[0].c === 0) {
        await conn.query(NEW_TABLE_SQL(schema));
      } else {
        await evolveTable(conn, schema);
      }

      const [existing] = await conn.query(
        `SELECT id FROM \`${schema}\`.isp_users WHERE role = 'admin' LIMIT 1`,
      );

      if (existing.length === 0) {
        const hash = await bcrypt.hash('Admin@2026', 10);
        const id = require('crypto').randomUUID();
        await conn.query(
          `
          INSERT INTO \`${schema}\`.isp_users
            (id, name, email, role, job_title, login, password_hash, active, is_active)
          VALUES (?, 'Administrador', ?, 'admin', 'Administrador do Sistema', ?, ?, 1, 1)
        `,
          [id, `admin@${slug}.local`, `admin.${slug}`, hash],
        );
        console.log(`  ⚠️  Usuário admin padrão criado: login=admin.${slug} / senha=Admin@2026`);
        console.log('      ⚠️  TROQUE A SENHA NO PRIMEIRO ACESSO!');
      }

      console.log(`  ✅ ${schema} — OK`);
    } catch (err) {
      console.error(`  ❌ ${schema} — ERRO: ${err.message}`);
    }
  }

  await conn.end();
  console.log('\nMigração 10 concluída!');
}

run();
