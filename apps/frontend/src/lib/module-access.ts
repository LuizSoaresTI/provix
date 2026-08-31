import { canAccessModule, type UserPermissions } from '@/lib/permissions';

export const MODULE_HOME_PATHS: { prefix: string; module: string }[] = [
  { prefix: '/dashboard', module: 'dashboard' },
  { prefix: '/clientes', module: 'clients' },
  { prefix: '/contratos', module: 'contracts' },
  { prefix: '/suporte', module: 'service_orders' },
  { prefix: '/financeiro', module: 'financial' },
  { prefix: '/faturamento', module: 'financial' },
  { prefix: '/relatorios', module: 'reports' },
  { prefix: '/anatel', module: 'reports' },
  { prefix: '/rede', module: 'network' },
  { prefix: '/estoque', module: 'stock' },
  { prefix: '/e/', module: 'stock' },
  { prefix: '/configuracoes', module: 'settings' },
  { prefix: '/planos', module: 'settings' },
  { prefix: '/planos-servico', module: 'settings' },
];

export function moduleForPath(pathname: string): string | null {
  const match = MODULE_HOME_PATHS.find(
    (item) => pathname === item.prefix || pathname.startsWith(item.prefix),
  );
  return match?.module ?? null;
}

export function canAccessPath(
  permissions: UserPermissions | undefined,
  pathname: string,
): boolean {
  const module = moduleForPath(pathname);
  if (!module) return true;
  return canAccessModule(permissions, module);
}

export function firstAllowedPath(permissions: UserPermissions | undefined): string {
  const order: { path: string; module: string }[] = [
    { path: '/dashboard', module: 'dashboard' },
    { path: '/clientes', module: 'clients' },
    { path: '/suporte', module: 'service_orders' },
    { path: '/rede', module: 'network' },
    { path: '/estoque/leitura', module: 'stock' },
    { path: '/financeiro', module: 'financial' },
    { path: '/relatorios', module: 'reports' },
    { path: '/configuracoes', module: 'settings' },
  ];
  for (const item of order) {
    if (canAccessModule(permissions, item.module)) {
      return item.path;
    }
  }
  return '/dashboard';
}
