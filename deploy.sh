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
TARGET=${1:-all}

echo ""
echo "=============================="
echo "  Provix Deploy — $TARGET"
echo "=============================="
echo ""

deploy_backend() {
  echo "→ [BACKEND] Iniciando build..."
  cd "$BACKEND_DIR"
  npm install --legacy-peer-deps
  npm run build
  pm2 restart provix-backend
  pm2 save
  echo "✅ [BACKEND] Deploy concluído"
}

deploy_frontend() {
  echo "→ [FRONTEND] Limpando build anterior..."
  cd "$FRONTEND_DIR"
  rm -rf .next

  echo "→ [FRONTEND] Instalando dependências..."
  npm install --legacy-peer-deps

  echo "→ [FRONTEND] Buildando..."
  npm run build

  echo "→ [FRONTEND] Reiniciando PM2..."
  pm2 restart provix-frontend
  pm2 save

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
sleep 2
HTTP_STATUS=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1/login)
echo "→ http://45.169.83.155/login → HTTP $HTTP_STATUS"

if [ "$HTTP_STATUS" = "200" ]; then
  echo "✅ Sistema online!"
else
  echo "❌ Sistema retornou $HTTP_STATUS — verificar logs:"
  echo "   pm2 logs provix-frontend --err --lines 20"
  echo "   pm2 logs provix-backend --err --lines 20"
fi
