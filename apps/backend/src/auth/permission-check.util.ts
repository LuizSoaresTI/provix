export type PermissionAction = 'view' | 'create' | 'edit' | 'delete';

export function isFlagTrue(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

export function moduleAllows(
  permissions: Record<string, unknown> | undefined,
  module: string,
  action: PermissionAction,
): boolean {
  if (!permissions) return false;
  const mod = permissions[module];
  if (action === 'view' && isFlagTrue(mod)) {
    return true;
  }
  if (mod && typeof mod === 'object' && !Array.isArray(mod)) {
    return isFlagTrue((mod as Record<string, unknown>)[action]);
  }
  return false;
}
