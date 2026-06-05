const TOKEN_KEY = 'provix_token';
const USER_KEY = 'provix_user';

export const setToken = (token: string) =>
  localStorage.setItem(TOKEN_KEY, token);

export const getToken = (): string | null =>
  localStorage.getItem(TOKEN_KEY);

export const removeToken = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
};

export const setUser = (user: object) =>
  localStorage.setItem(USER_KEY, JSON.stringify(user));

export const getUser = () => {
  const u = localStorage.getItem(USER_KEY);
  return u ? JSON.parse(u) : null;
};

export const isAuthenticated = (): boolean => !!getToken();
