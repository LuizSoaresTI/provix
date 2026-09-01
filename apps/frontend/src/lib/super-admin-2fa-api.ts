import api from '@/lib/api';
import type { AuthResponse } from '@/types';

export type SuperAdminUserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  is_active: number | boolean;
  totp_enabled?: number | boolean;
};

export type TotpStatus = { enabled: boolean };

export type TotpSetupResponse = {
  otpauth_url: string;
  qr_code_data_uri: string;
  secret_manual_entry: string;
};

export type TotpActivateResponse = {
  enabled: boolean;
  backup_codes: string[];
};

export type TotpRegenerateResponse = {
  backup_codes: string[];
};

export function totpErrorMessage(error: unknown, fallback: string): string {
  const err = error as {
    response?: { status?: number; data?: { message?: string | string[] } };
  };
  if (err.response?.status === 429) {
    return 'Muitas tentativas. Aguarde um minuto e tente novamente.';
  }
  const msg = err.response?.data?.message;
  if (Array.isArray(msg) && msg[0]) return String(msg[0]);
  if (typeof msg === 'string' && msg.trim()) return msg.trim();
  return fallback;
}

export const getSuperAdminUsers = () => api.get<SuperAdminUserRow[]>('/users');

export const getTotpStatus = () =>
  api.get<TotpStatus>('/auth/super-admin/2fa/status');

export const setupTotp = () =>
  api.post<TotpSetupResponse>('/auth/super-admin/2fa/setup');

export const activateTotp = (code: string) =>
  api.post<TotpActivateResponse>('/auth/super-admin/2fa/activate', { code });

export const disableTotp = (code: string) =>
  api.post<{ enabled: boolean }>('/auth/super-admin/2fa/disable', { code });

export const regenerateTotpBackupCodes = (code: string) =>
  api.post<TotpRegenerateResponse>('/auth/super-admin/2fa/regenerate-backup-codes', {
    code,
  });

export const verifySuperAdmin2fa = (pre_auth_token: string, code: string) =>
  api.post<AuthResponse>('/auth/super-admin/2fa/verify', { pre_auth_token, code });
