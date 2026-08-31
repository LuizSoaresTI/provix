export type PermissionAction = 'view' | 'create' | 'edit' | 'delete';

export type CrudModulePermissions = {
  view?: boolean;
  create?: boolean;
  edit?: boolean;
  delete?: boolean;
};

export type UserPermissions = Record<string, unknown> & {
  stock?: CrudModulePermissions;
};

export const PERMISSION_DENIED_MESSAGE =
  'Sem permissao para esta acao. Se voce acredita que deveria ter acesso, faca login novamente.';

export function parseJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function resolveUserPermissions(
  user: { permissions?: UserPermissions } | null | undefined,
  token: string | null,
): UserPermissions | undefined {
  if (user?.permissions) {
    return user.permissions;
  }
  if (!token) return undefined;
  const payload = parseJwtPayload(token);
  return payload?.permissions as UserPermissions | undefined;
}

export function hasModulePermission(
  permissions: UserPermissions | undefined,
  module: string,
  action: PermissionAction,
): boolean {
  if (!permissions) return false;
  const mod = permissions[module];
  if (action === 'view' && (mod === true || mod === 1 || mod === '1')) {
    return true;
  }
  if (mod && typeof mod === 'object') {
    const value = (mod as CrudModulePermissions)[action];
    return value === true || value === 1;
  }
  return false;
}

export function canAccessModule(
  permissions: UserPermissions | undefined,
  module: string,
): boolean {
  return hasModulePermission(permissions, module, 'view');
}
