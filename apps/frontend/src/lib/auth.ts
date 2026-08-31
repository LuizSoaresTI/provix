const TOKEN_KEY = 'provix_token';
const USER_KEY = 'provix_user';
const TOKEN_COOKIE = 'provix_token';
const AUTH_COOKIE = 'provix_auth';
const AUTH_MAX_AGE = 8 * 60 * 60;

function cookieAttrs(maxAge: number): string {
  const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '';
  return `path=/; max-age=${maxAge}; SameSite=Lax${secure}`;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export const setToken = (token: string) => {
  localStorage.setItem(TOKEN_KEY, token);
  document.cookie = `${AUTH_COOKIE}=1; ${cookieAttrs(AUTH_MAX_AGE)}`;
  if (token.length < 3500) {
    document.cookie = `${TOKEN_COOKIE}=${encodeURIComponent(token)}; ${cookieAttrs(AUTH_MAX_AGE)}`;
  } else {
    document.cookie = `${TOKEN_COOKIE}=; ${cookieAttrs(0)}`;
  }
};

export const getToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  const fromStorage = localStorage.getItem(TOKEN_KEY);
  if (fromStorage) return fromStorage;
  const fromCookie = readCookie(TOKEN_COOKIE);
  if (fromCookie) {
    localStorage.setItem(TOKEN_KEY, fromCookie);
    return fromCookie;
  }
  return null;
};

export const removeToken = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  if (typeof document !== 'undefined') {
    document.cookie = `${TOKEN_COOKIE}=; ${cookieAttrs(0)}`;
    document.cookie = `${AUTH_COOKIE}=; ${cookieAttrs(0)}`;
  }
};

export const setUser = (user: object) =>
  localStorage.setItem(USER_KEY, JSON.stringify(user));

export const getUser = () => {
  const u = localStorage.getItem(USER_KEY);
  return u ? JSON.parse(u) : null;
};

export const isAuthenticated = (): boolean => !!getToken();
