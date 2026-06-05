#!/usr/bin/env bash
# Importa dump Provix (provix_core + provix_isp_*) e configura usuário do .env
# Uso:
#   bash scripts/import-provix-dump.sh                    # usa provix-only.sql no mesmo dir do dump
#   bash scripts/import-provix-dump.sh /caminho/dump.sql  # ou arquivo direto já limpo

set -euo pipefail

cd "$(dirname "$0")/.."
ENV_FILE=".env"
SQL_FILE="${1:-}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Crie $ENV_FILE antes de importar."
  exit 1
fi

set -a
# shellcheck disable=SC1090
source <(grep -E '^DB_' "$ENV_FILE" | grep -v '^#')
set +a

: "${DB_USER:=provix}"
: "${DB_PASS:?Defina DB_PASS em .env}"
: "${DB_HOST:=localhost}"
: "${DB_PORT:=3306}"

if [[ -z "$SQL_FILE" ]]; then
  echo "Informe o arquivo .sql (de preferência gerado por extract-provix-dump.sh)"
  exit 1
fi

if [[ ! -f "$SQL_FILE" ]]; then
  echo "Arquivo não encontrado: $SQL_FILE"
  exit 1
fi

mysql_root() {
  if command -v sudo >/dev/null && sudo mysql -h "$DB_HOST" -P "$DB_PORT" -e "SELECT 1" &>/dev/null; then
    sudo mysql -h "$DB_HOST" -P "$DB_PORT" "$@"
  else
    mysql -h "$DB_HOST" -P "$DB_PORT" -u root "$@"
  fi
}

echo "==> 1/3 Criando usuário e permissões (${DB_USER}@localhost)..."
mysql_root <<EOSQL
CREATE DATABASE IF NOT EXISTS \`provix_core\`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON \`provix_core\`.* TO '${DB_USER}'@'localhost';
GRANT ALL PRIVILEGES ON \`provix_isp_%\`.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
EOSQL

echo "==> 2/3 Importando $(basename "$SQL_FILE") (pode demorar)..."
mysql_root < "$SQL_FILE"

echo "==> 3/3 Verificando..."
mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$DB_PASS" -e "
  SELECT 'provix_core.providers' AS t, COUNT(*) AS n FROM provix_core.providers
  UNION ALL
  SELECT 'provix_core.users', COUNT(*) FROM provix_core.users
  UNION ALL
  SELECT 'provix_isp_bflink.clients', COUNT(*) FROM provix_isp_bflink.clients;
"

echo ""
echo "Importação concluída. Reinicie o backend: npm run start:dev"
