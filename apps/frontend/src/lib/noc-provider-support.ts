import { getToken, getUser, setToken, setUser } from './auth';
import { parseJwtPayload, type UserPermissions } from './permissions';

const SAVED_TOKEN_KEY = 'provix_noc_saved_token';
const SAVED_USER_KEY = 'provix_noc_saved_user';
const SUPPORT_STARTED_KEY = 'provix_noc_provider_support_started_at';

export function isNocProviderSupportSession(): boolean {
  if (typeof window === 'undefined') return false;
  return !!sessionStorage.getItem(SAVED_TOKEN_KEY);
}

export function getNocProviderSupportStartedAt(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(SUPPORT_STARTED_KEY);
}

export function saveSuperAdminSessionForNocProviderAccess(): void {
  const token = getToken();
  const user = getUser();
  if (!token || !user) return;
  sessionStorage.setItem(SAVED_TOKEN_KEY, token);
  sessionStorage.setItem(SAVED_USER_KEY, JSON.stringify(user));
  sessionStorage.setItem(SUPPORT_STARTED_KEY, new Date().toISOString());
}

export function applyNocProviderAccessSession(
  accessToken: string,
  user: Record<string, unknown>,
): void {
  setToken(accessToken);
  const jwtPayload = parseJwtPayload(accessToken);
  setUser({
    ...user,
    ...(jwtPayload?.permissions
      ? { permissions: jwtPayload.permissions as UserPermissions }
      : {}),
  });
}

export function restoreSuperAdminSessionFromNocProviderAccess(): boolean {
  const token = sessionStorage.getItem(SAVED_TOKEN_KEY);
  const userRaw = sessionStorage.getItem(SAVED_USER_KEY);
  if (!token || !userRaw) return false;

  setToken(token);
  try {
    setUser(JSON.parse(userRaw));
  } catch {
    return false;
  }

  sessionStorage.removeItem(SAVED_TOKEN_KEY);
  sessionStorage.removeItem(SAVED_USER_KEY);
  sessionStorage.removeItem(SUPPORT_STARTED_KEY);
  return true;
}

export function clearNocProviderSupportSessionStorage(): void {
  sessionStorage.removeItem(SAVED_TOKEN_KEY);
  sessionStorage.removeItem(SAVED_USER_KEY);
  sessionStorage.removeItem(SUPPORT_STARTED_KEY);
}
