const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

function loadEnv() {
  const envPath = path.join(__dirname, '..', '..', '..', '.env');
  if (!fs.existsSync(envPath)) {
    return {
      DB_HOST: 'localhost',
      DB_PORT: '3306',
      DB_USER: 'provix',
      DB_NAME: 'provix_core',
    };
  }
  return Object.fromEntries(
    fs
      .readFileSync(envPath, 'utf8')
      .split('\n')
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i), l.slice(i + 1)];
      }),
  );
}

function getProvixRoot() {
  if (process.env.PROVIX_ROOT) return process.env.PROVIX_ROOT;
  try {
    fs.accessSync('/var/www/provix', fs.constants.W_OK);
    return '/var/www/provix';
  } catch {
    return path.join(__dirname, '..', '..', '..', '..');
  }
}

async function getConnection() {
  const env = loadEnv();
  const password = process.env.DB_PASS || env.DB_PASS;
  if (!password) {
    throw new Error('DB_PASS nao definido — configure apps/backend/.env antes de rodar este script');
  }
  return mysql.createConnection({
    host: process.env.DB_HOST || env.DB_HOST || 'localhost',
    port: +(process.env.DB_PORT || env.DB_PORT || 3306),
    user: process.env.DB_USER || env.DB_USER || 'provix',
    password,
    database: process.env.DB_NAME || env.DB_NAME || 'provix_core',
    multipleStatements: true,
  });
}

module.exports = { loadEnv, getConnection, getProvixRoot };
