import { canAccessModule, hasModulePermission, type UserPermissions } from '@/lib/permissions';

export const MODULE_HOME_PATHS: { prefix: string; module: string }[] = [
  { prefix: '/dashboard', module: 'dashboard' },
  { prefix: '/os', module: 'service_orders' },
  { prefix: '/clientes', module: 'clients' },
  { prefix: '/consulta', module: 'clients' },
  { prefix: '/pre-cadastro', module: 'clients' },
  { prefix: '/contratos', module: 'contracts' },
  { prefix: '/suporte', module: '__super_admin_only__' },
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

function canOpenNetworkEquipment(permissions: UserPermissions | undefined): boolean {
  return canAccessModule(permissions, 'network') || canAccessModule(permissions, 'settings');
}

export function canAccessPath(
  permissions: UserPermissions | undefined,
  pathname: string,
): boolean {
  if (
    pathname === '/rede' ||
    pathname === '/rede/' ||
    pathname.startsWith('/rede/olts') ||
    pathname.startsWith('/rede/monitoramento') ||
    pathname.startsWith('/rede/tr069') ||
    pathname.startsWith('/configuracoes/olts') ||
    pathname.startsWith('/configuracoes/tr069')
  ) {
    return canOpenNetworkEquipment(permissions);
  }
  if (pathname === '/clientes/novo' || pathname.startsWith('/clientes/novo/')) {
    return hasModulePermission(permissions, 'clients', 'create');
  }
  if (/^\/clientes\/[^/]+\/editar/.test(pathname)) {
    return hasModulePermission(permissions, 'clients', 'edit');
  }
  if (pathname === '/clientes' || pathname === '/clientes/') {
    return canAccessModule(permissions, 'clients');
  }
  if (pathname.startsWith('/clientes/')) {
    return (
      canAccessModule(permissions, 'clients') ||
      canAccessModule(permissions, 'service_orders')
    );
  }
  const module = moduleForPath(pathname);
  if (!module) return true;
  return canAccessModule(permissions, module);
}

export function firstAllowedPath(permissions: UserPermissions | undefined): string {
  const order: { path: string; module: string }[] = [
    { path: '/dashboard', module: 'dashboard' },
    { path: '/clientes', module: 'clients' },
    { path: '/os', module: 'service_orders' },
    { path: '/contratos', module: 'contracts' },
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
