import { getToken, getUser } from './auth';
import { parseJwtPayload } from './permissions';

/** Rotas do painel ISP que exigem providerSlug no JWT. */
const ISP_ADMIN_ROUTE_PREFIXES = [
  '/clientes',
  '/contratos',
  '/rede',
  '/configuracoes',
  '/financeiro',
  '/planos-servico',
  '/anatel',
  '/estoque',
  '/relatorios',
];

export function isIspAdminRoute(pathname: string): boolean {
  return ISP_ADMIN_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function getJwtProviderSlug(token: string | null = getToken()): string | null {
  const payload = parseJwtPayload(token || '');
  const slug = payload?.providerSlug;
  return typeof slug === 'string' && slug.trim() ? slug.trim() : null;
}

export function getJwtRole(token: string | null = getToken()): string | null {
  const payload = parseJwtPayload(token || '');
  const role = payload?.role;
  return typeof role === 'string' && role.trim() ? role.trim() : null;
}

export function hasProviderContextInJwt(token: string | null = getToken()): boolean {
  return !!getJwtProviderSlug(token);
}

export function isSuperAdminJwt(token: string | null = getToken()): boolean {
  return getJwtRole(token) === 'super_admin';
}

/** JWT e usuario local devem concordar sobre o contexto de provedor. */
export function isAuthContextConsistent(): boolean {
  const token = getToken();
  const user = getUser();
  if (!token || !user) return true;

  const jwtRole = getJwtRole(token);
  const jwtSlug = getJwtProviderSlug(token);
  const userSlug = user?.provider?.slug;

  if (jwtRole === 'super_admin') {
    return !userSlug;
  }

  if (userSlug && jwtSlug && userSlug !== jwtSlug) {
    return false;
  }

  if (user?.role && user.role !== 'super_admin' && !jwtSlug) {
    return false;
  }

  return true;
}

export const PROVIDER_CONTEXT_FORBIDDEN_MESSAGE =
  'Acesso restrito a usuarios de provedor';
