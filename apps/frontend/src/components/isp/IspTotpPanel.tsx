'use client';

import TotpManagePanel, { type TotpManageApi } from '@/components/security/TotpManagePanel';
import {
  activateIspTotp,
  disableIspTotp,
  getIspTotpStatus,
  regenerateIspTotpBackupCodes,
  setupIspTotp,
} from '@/lib/isp-2fa-api';

const api: TotpManageApi = {
  getStatus: getIspTotpStatus,
  setup: setupIspTotp,
  activate: activateIspTotp,
  disable: disableIspTotp,
  regenerate: regenerateIspTotpBackupCodes,
};

export default function IspTotpPanel() {
  return (
    <TotpManagePanel
      api={api}
      treatStatusNotFoundAsUnavailable
      inactiveHint="Ative o autenticador (Google Authenticator, Authy ou similar) para proteger sua conta."
    />
  );
}
