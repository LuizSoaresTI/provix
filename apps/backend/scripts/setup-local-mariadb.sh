#!/usr/bin/env bash
# Cria usuário e banco local alinhados ao apps/backend/.env
# Uso: sudo bash scripts/setup-local-mariadb.sh

set -euo pipefail

cd "$(dirname "$0")/.."
ENV_FILE=".env"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Arquivo $ENV_FILE não encontrado em $(pwd)"
  exit 1
fi

# Carrega DB_* do .env (sem expor no histórico além deste script)
set -a
# shellcheck disable=SC1090
source <(grep -E '^DB_|^#' "$ENV_FILE" | grep -v '^#' || true)
set +a

: "${DB_USER:=provix}"
: "${DB_PASS:?Defina DB_PASS em .env}"
: "${DB_NAME:=provix_core}"

echo "Configurando MariaDB local: usuário=${DB_USER}, banco=${DB_NAME}"

mysql <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';

GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
GRANT ALL PRIVILEGES ON \`provix_isp_%\`.* TO '${DB_USER}'@'localhost';

FLUSH PRIVILEGES;
SQL

echo "OK. Testando conexão..."
node -e "
const mysql=require('mysql2/promise');
mysql.createConnection({
  host: process.env.DB_HOST||'localhost',
  port: +(process.env.DB_PORT||3306),
  user: '${DB_USER}',
  password: '${DB_PASS}',
  database: '${DB_NAME}',
}).then(c=>c.query('SELECT 1')).then(()=>console.log('Conexão com ${DB_NAME} funcionou.')).catch(e=>{console.error(e.message);process.exit(1)});
"
