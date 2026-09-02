import api from '@/lib/api';
import type { AuthResponse } from '@/types';
import {
  totpErrorMessage,
  type TotpActivateResponse,
  type TotpRegenerateResponse,
  type TotpSetupResponse,
  type TotpStatus,
} from '@/lib/super-admin-2fa-api';

export { totpErrorMessage };
export type { TotpActivateResponse, TotpRegenerateResponse, TotpSetupResponse, TotpStatus };

export function isTotpNotFound(error: unknown): boolean {
  const err = error as { response?: { status?: number } };
  return err.response?.status === 404;
}

export const getIspTotpStatus = () => api.get<TotpStatus>('/isp/2fa/status');

export const setupIspTotp = () => api.post<TotpSetupResponse>('/isp/2fa/setup');

export const activateIspTotp = (code: string) =>
  api.post<TotpActivateResponse>('/isp/2fa/activate', { code });

export const disableIspTotp = (code: string) =>
  api.post<{ enabled: boolean }>('/isp/2fa/disable', { code });

export const regenerateIspTotpBackupCodes = (code: string) =>
  api.post<TotpRegenerateResponse>('/isp/2fa/regenerate-backup-codes', { code });

export const verifyProvider2fa = (pre_auth_token: string, code: string) =>
  api.post<AuthResponse>('/auth/provider/2fa/verify', { pre_auth_token, code });
