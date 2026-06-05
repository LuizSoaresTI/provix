#!/usr/bin/env bash
# Garante src/common/paths.ts e dist/common/paths.js (corrige MODULE_NOT_FOUND no PM2)
set -euo pipefail

BACKEND="$(cd "$(dirname "$0")/.." && pwd)"
cd "$BACKEND"

PATHS_SRC="$BACKEND/src/common/paths.ts"
PATHS_DIST="$BACKEND/dist/common/paths.js"

if [[ -f "$PATHS_DIST" ]]; then
  echo "OK: $PATHS_DIST já existe."
  exit 0
fi

mkdir -p "$BACKEND/src/common"

if [[ ! -f "$PATHS_SRC" ]]; then
  cat > "$PATHS_SRC" << 'EOF'
import { accessSync, constants, existsSync, mkdirSync } from 'fs';
import { join } from 'path';

let cachedRoot: string | null = null;

export function getProvixRoot(): string {
  if (cachedRoot) return cachedRoot;

  if (process.env.PROVIX_ROOT) {
    cachedRoot = process.env.PROVIX_ROOT;
    return cachedRoot;
  }

  const production = '/var/www/provix';
  try {
    accessSync(production, constants.W_OK);
    cachedRoot = production;
    return cachedRoot;
  } catch {
    cachedRoot = join(process.cwd(), '..', '..');
    return cachedRoot;
  }
}

export function ensureDir(...segments: string[]): string {
  const dir = join(getProvixRoot(), ...segments);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getUploadsDir(...segments: string[]): string {
  return ensureDir('uploads', ...segments);
}

export function getCertsDir(slug: string): string {
  return ensureDir('certs', slug);
}
EOF
  echo "Criado: $PATHS_SRC"
fi

echo "==> npm run build..."
npm run build

if [[ ! -f "$PATHS_DIST" ]]; then
  echo "ERRO: build não gerou $PATHS_DIST" >&2
  exit 1
fi

echo "OK: $PATHS_DIST"
echo "Reinicie: pm2 restart provix-backend"
