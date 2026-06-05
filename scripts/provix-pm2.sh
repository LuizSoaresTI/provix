#!/usr/bin/env bash
# Build + PM2 — sistema fica rodando em segundo plano
set -euo pipefail

export PATH="${HOME}/.local/node-v22/bin:${PATH}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

cmd="${1:-start}"

case "$cmd" in
  build)
    echo "==> Build backend..."
    cd apps/backend && npm run build
    echo "==> Build frontend..."
    cd ../frontend && npm run build
    echo "Build concluído."
    ;;
  start)
    "$0" build
    if ! command -v pm2 >/dev/null; then
      echo "Instalando PM2..."
      npm install -g pm2
    fi
    pm2 start "$ROOT/ecosystem.config.js"
    pm2 save
    echo ""
    pm2 status
    echo ""
    echo "Frontend: http://localhost:3000"
    echo "API:      http://localhost:3001/api"
    echo "Logs:     pm2 logs"
    echo "Parar:    pm2 stop provix-backend provix-frontend"
    ;;
  stop)
    pm2 stop provix-backend provix-frontend 2>/dev/null || true
    echo "Provix parado (PM2)."
    ;;
  restart)
    pm2 restart provix-backend provix-frontend
    pm2 status
    ;;
  status)
    pm2 status
    ;;
  logs)
    pm2 logs
    ;;
  *)
    echo "Uso: $0 {build|start|stop|restart|status|logs}"
    exit 1
    ;;
esac
