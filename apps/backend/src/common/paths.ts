import { accessSync, constants, existsSync, mkdirSync } from 'fs';
import { join } from 'path';

let cachedRoot: string | null = null;

/** Raiz do projeto: produção `/var/www/provix` ou repositório local (override com PROVIX_ROOT). */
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
    // cwd típico: apps/backend → raiz do monorepo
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

/** Diretorio de certificados: certs/{slug}/ ou certs/{slug}/{accountId}/ quando informado. */
export function getCertsDir(slug: string, accountId?: number | string): string {
  if (accountId != null && String(accountId).trim() !== '') {
    return ensureDir('certs', slug, String(accountId));
  }
  return ensureDir('certs', slug);
}
