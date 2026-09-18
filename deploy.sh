#!/bin/bash
# ============================================================
# Provix — Script de Deploy
# Uso:
#   ./deploy.sh backend    → só backend
#   ./deploy.sh frontend   → só frontend
#   ./deploy.sh all        → backend + frontend
# ============================================================

set -e

BACKEND_DIR="/var/www/provix/apps/backend"
FRONTEND_DIR="/var/www/provix/apps/frontend"
BACKEND_API_URL="${BACKEND_API_URL:-http://127.0.0.1:3001}"
FRONTEND_URL="${FRONTEND_URL:-http://127.0.0.1:3000}"
TARGET=${1:-all}

echo ""
echo "=============================="
echo "  Provix Deploy — $TARGET"
echo "=============================="
echo ""

verify_backend_health() {
  echo ""
  echo "→ [BACKEND] Verificando saude da API e do banco..."

  local error_log="${HOME}/.pm2/logs/provix-backend-error.log"
  local health_body http_status attempt max_attempts
  health_body=$(mktemp)
  max_attempts=10
  attempt=0
  http_status="000"

  while [ "$attempt" -lt "$max_attempts" ]; do
    sleep 3
    http_status=$(curl -s -o "$health_body" -w '%{http_code}' \
      --connect-timeout 5 --max-time 15 \
      "${BACKEND_API_URL}/api/health" 2>/dev/null || echo "000")
    if [ "$http_status" = "200" ]; then
      rm -f "$health_body"
      echo "✅ [BACKEND] API e banco operacionais (GET /api/health → HTTP 200)"
      return 0
    fi
    attempt=$((attempt + 1))
  done

  if [ -f "$error_log" ] && [ "${BACKEND_ERROR_LOG_BYTES_BEFORE:-0}" -gt 0 ] 2>/dev/null; then
    local new_errors
    new_errors=$(tail -c +"$((BACKEND_ERROR_LOG_BYTES_BEFORE + 1))" "$error_log" 2>/dev/null || true)
    if echo "$new_errors" | grep -qiE 'Unable to connect to the database|ECONNREFUSED|AggregateError|Unknown database'; then
      echo "❌ [BACKEND] Erro de conexao com banco detectado nos logs do PM2 apos o restart:"
      echo "$new_errors" | tail -15
      echo ""
    fi
  fi

  local pm2_status
  pm2_status=$(pm2 describe provix-backend 2>/dev/null | awk -F'│' '/│ status / {gsub(/ /, "", $3); print $3; exit}')
  echo "❌ [BACKEND] Health check falhou — HTTP ${http_status} (PM2: ${pm2_status:-desconhecido})"
  echo "   URL: ${BACKEND_API_URL}/api/health"
  if [ -s "$health_body" ]; then
    echo "   Resposta: $(cat "$health_body")"
  fi
  echo ""
  echo "   Verifique DB_HOST no .env de producao (nao sobrescrever via rsync)."
  echo "   pm2 logs provix-backend --err --lines 30"
  rm -f "$health_body"
  return 1
}

deploy_backend() {
  echo "→ [BACKEND] Iniciando build..."
  cd "$BACKEND_DIR"

  LOCK_HASH_FILE=".last-install-lock-hash"
  CURRENT_LOCK_HASH=$(md5sum package-lock.json | awk '{print $1}')
  if [ ! -f "$LOCK_HASH_FILE" ] || [ "$(cat "$LOCK_HASH_FILE" 2>/dev/null)" != "$CURRENT_LOCK_HASH" ]; then
    echo "→ [BACKEND] package-lock.json mudou — instalando dependências..."
    npm install --legacy-peer-deps
    echo "$CURRENT_LOCK_HASH" > "$LOCK_HASH_FILE"
  else
    echo "→ [BACKEND] Dependências já atualizadas (lock inalterado) — pulando npm install"
  fi

  npm run build

  local error_log="${HOME}/.pm2/logs/provix-backend-error.log"
  BACKEND_ERROR_LOG_BYTES_BEFORE=0
  if [ -f "$error_log" ]; then
    BACKEND_ERROR_LOG_BYTES_BEFORE=$(stat -c%s "$error_log" 2>/dev/null || echo 0)
  fi

  pm2 restart provix-backend
  pm2 save

  verify_backend_health
  echo "✅ [BACKEND] Deploy concluído"
}

deploy_frontend() {
  cd "$FRONTEND_DIR"

  # Limpa builds temporários órfãos de execuções anteriores (não o atual $$)
  for old_dir in .next-build-*; do
    [ -d "$old_dir" ] && [ "$old_dir" != ".next-build-$$" ] && rm -rf "$old_dir"
  done

  echo "→ [FRONTEND] Verificando dependências..."
  LOCK_HASH_FILE=".last-install-lock-hash"
  CURRENT_LOCK_HASH=$(md5sum package-lock.json | awk '{print $1}')
  if [ ! -f "$LOCK_HASH_FILE" ] || [ "$(cat "$LOCK_HASH_FILE" 2>/dev/null)" != "$CURRENT_LOCK_HASH" ]; then
    echo "→ [FRONTEND] package-lock.json mudou — instalando dependências..."
    npm install --legacy-peer-deps
    echo "$CURRENT_LOCK_HASH" > "$LOCK_HASH_FILE"
  else
    echo "→ [FRONTEND] Dependências já atualizadas (lock inalterado) — pulando npm install"
  fi

  BUILD_DIR=".next-build-$$"
  rm -rf "$BUILD_DIR"
  mkdir -p "$BUILD_DIR"

  # Reaproveita o cache de build do Next.js para builds incrementais
  if [ -d .next/cache ]; then
    echo "→ [FRONTEND] Reaproveitando cache de build (.next/cache)..."
    cp -r .next/cache "$BUILD_DIR/cache"
  fi

  echo "→ [FRONTEND] Buildando..."

  # VALIDACAO CRITICA: NEXT_PUBLIC_API_URL deve ser exatamente o valor de producao
  REQUIRED_API_URL="https://app.provixisp.com.br/api"
  ENV_FILE="$FRONTEND_DIR/.env.local"

  if [ ! -f "$ENV_FILE" ]; then
    echo "ERRO: $ENV_FILE nao encontrado. Crie o arquivo antes de fazer deploy."
    exit 1
  fi

  CURRENT_URL=$(grep "^NEXT_PUBLIC_API_URL=" "$ENV_FILE" | cut -d'=' -f2-)

  if [ "$CURRENT_URL" != "$REQUIRED_API_URL" ]; then
    echo "ERRO CRITICO: NEXT_PUBLIC_API_URL incorreto em $ENV_FILE"
    echo "  Encontrado:  $CURRENT_URL"
    echo "  Esperado:    $REQUIRED_API_URL"
    echo "Corrija o arquivo e tente novamente. Mixed Content quebra todas as requisicoes."
    exit 1
  fi

  echo "OK: NEXT_PUBLIC_API_URL validado: $CURRENT_URL"

  if ! NEXT_DIST_DIR="$BUILD_DIR" npm run build; then
    rm -rf "$BUILD_DIR"
    echo "ERRO: build do frontend falhou"
    exit 1
  fi

  echo "→ [FRONTEND] Ativando novo build..."
  rm -rf .next.old 2>/dev/null || true
  if [ -d .next ]; then
    mv .next .next.old
  fi
  mv "$BUILD_DIR" .next
  rm -rf .next.old

  echo "→ [FRONTEND] Reiniciando PM2..."
  pm2 restart provix-frontend
  pm2 save

  # Descarta mudanças transitórias que o build injeta no tsconfig (paths de build temporário)
  if ! git diff --quiet -- tsconfig.json 2>/dev/null; then
    git checkout -- tsconfig.json
    echo "→ [FRONTEND] tsconfig.json restaurado (mudanças de build descartadas)"
  fi

  echo "✅ [FRONTEND] Deploy concluído"
  echo ""
  echo "⚠️  IMPORTANTE: Limpe o cache do navegador!"
  echo "   Ctrl+Shift+R ou abra em aba anônima"
}

case "$TARGET" in
  backend)
    deploy_backend
    ;;
  frontend)
    deploy_frontend
    ;;
  all)
    deploy_backend
    echo ""
    deploy_frontend
    ;;
  *)
    echo "Uso: ./deploy.sh [backend|frontend|all]"
    exit 1
    ;;
esac

echo ""
echo "=============================="
echo "  Status PM2"
echo "=============================="
pm2 list

echo ""
echo "=============================="
echo "  Verificação rápida"
echo "=============================="

DEPLOY_OK=true

if [ "$TARGET" = "backend" ] || [ "$TARGET" = "all" ]; then
  echo "→ Backend: verificado apos restart (GET /api/health)"
fi

if [ "$TARGET" = "frontend" ] || [ "$TARGET" = "all" ]; then
  sleep 2
  FRONTEND_STATUS=$(curl -s -o /dev/null -w '%{http_code}' --connect-timeout 5 --max-time 15 "${FRONTEND_URL}/login" 2>/dev/null || echo "000")
  echo "→ Frontend ${FRONTEND_URL}/login → HTTP ${FRONTEND_STATUS}"
  if [ "$FRONTEND_STATUS" != "200" ]; then
    DEPLOY_OK=false
    echo "❌ Frontend nao respondeu HTTP 200"
    echo "   pm2 logs provix-frontend --err --lines 20"
  fi
fi

if [ "$DEPLOY_OK" = true ]; then
  echo "✅ Sistema online!"
else
  echo ""
  echo "❌ Deploy finalizado com falha na verificacao — corrija antes de considerar producao OK."
  exit 1
fi
