'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  getNocProviderSupportStartedAt,
  isNocProviderSupportSession,
  restoreSuperAdminSessionFromNocProviderAccess,
} from '@/lib/noc-provider-support';

function formatStartedAt(iso: string | null): string {
  if (!iso) {
    return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export default function NocProviderSupportBanner() {
  const router = useRouter();
  const active = isNocProviderSupportSession();
  const startedLabel = useMemo(
    () => formatStartedAt(getNocProviderSupportStartedAt()),
    [active],
  );

  if (!active) return null;

  const handleEndSession = () => {
    if (restoreSuperAdminSessionFromNocProviderAccess()) {
      router.push('/suporte');
      window.location.reload();
      return;
    }
    router.push('/login');
  };

  return (
    <div className="border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          Sessao de suporte NOC no painel administrativo do provedor — iniciada as {startedLabel}
        </span>
        <button
          type="button"
          onClick={handleEndSession}
          className="rounded-md border border-amber-400 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-[#1a1a1a] dark:text-amber-200"
        >
          Encerrar e voltar ao Super Admin
        </button>
      </div>
    </div>
  );
}
