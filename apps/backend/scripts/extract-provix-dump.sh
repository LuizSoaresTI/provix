#!/usr/bin/env bash
# Extrai só provix_core + provix_isp_* de um dump phpMyAdmin "completo"
# Uso: bash scripts/extract-provix-dump.sh /caminho/provix.sql [saida.sql]

set -euo pipefail

IN="${1:?Informe o arquivo .sql (ex.: /home/luiznoc/Downloads/provix.sql)}"
OUT="${2:-$(dirname "$IN")/provix-only.sql}"

if [[ ! -f "$IN" ]]; then
  echo "Arquivo não encontrado: $IN"
  echo ""
  echo "Arquivos .sql comuns:"
  find /home/luiznoc/Downloads /home/luiznoc/Desktop -maxdepth 2 -name '*.sql' 2>/dev/null || true
  exit 1
fi

awk '
  /CREATE DATABASE IF NOT EXISTS `provix_core`/ { found=1 }
  found && /^COMMIT;$/ { print; exit }
  found { print }
' "$IN" \
  | grep -v 'Erro ao ler dados' \
  | grep -v '&#039;' \
  | grep -v 'ERRO AO RODAR' \
  | grep -v 'pma__' \
  > "$OUT"

if ! grep -q 'provix_core' "$OUT"; then
  echo "Nenhum bloco provix_core encontrado em: $IN"
  echo "Exporte de novo no phpMyAdmin só os bancos provix_core e provix_isp_*"
  exit 1
fi

TMP="$(mktemp)"
{
  echo "SET NAMES utf8mb4;"
  echo "SET FOREIGN_KEY_CHECKS=0;"
  echo "SET SQL_MODE='NO_AUTO_VALUE_ON_ZERO';"
  cat "$OUT"
  echo "SET FOREIGN_KEY_CHECKS=1;"
} > "$TMP"
mv "$TMP" "$OUT"

LINES=$(wc -l < "$OUT")
SIZE=$(du -h "$OUT" | cut -f1)
echo "OK: $OUT ($LINES linhas, $SIZE)"
echo "Importe com: sudo bash scripts/import-provix-dump.sh \"$OUT\""
