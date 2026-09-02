'use client';

import TotpManagePanel, { type TotpManageApi } from '@/components/security/TotpManagePanel';
import {
  activateTotp,
  disableTotp,
  getTotpStatus,
  regenerateTotpBackupCodes,
  setupTotp,
} from '@/lib/super-admin-2fa-api';

const api: TotpManageApi = {
  getStatus: getTotpStatus,
  setup: setupTotp,
  activate: activateTotp,
  disable: disableTotp,
  regenerate: regenerateTotpBackupCodes,
};

export default function SuperAdminTotpPanel() {
  return (
    <TotpManagePanel
      api={api}
      inactiveHint="Ative o autenticador (Google Authenticator, Authy ou similar) para proteger sua conta super_admin."
    />
  );
}
