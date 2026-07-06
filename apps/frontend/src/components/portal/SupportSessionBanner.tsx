'use client';

import { useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  clearPortalSession,
  getPortalSupportStartedAt,
  isPortalSupportSession,
} from '@/lib/portal-utils';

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

export default function SupportSessionBanner() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();

  const active = slug ? isPortalSupportSession(slug) : false;
  const startedLabel = useMemo(
    () => formatStartedAt(slug ? getPortalSupportStartedAt(slug) : null),
    [slug, active],
  );

  if (!slug || !active) return null;

  const handleEndSession = () => {
    clearPortalSession(slug);
    router.push(`/${slug}/central/login`);
  };

  return (
    <div
      style={{
        background: '#FEF3C7',
        borderBottom: '1px solid #FCD34D',
        color: '#92400E',
        padding: '10px 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        flexWrap: 'wrap',
        fontSize: '13px',
      }}
    >
      <span>
        Sessao de suporte — NOC Tecnologia Inteligente — iniciada as {startedLabel}
      </span>
      <button
        type="button"
        onClick={handleEndSession}
        style={{
          background: '#fff',
          border: '1px solid #F59E0B',
          color: '#92400E',
          padding: '5px 12px',
          borderRadius: '6px',
          fontSize: '12px',
          fontWeight: 500,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        Encerrar sessao
      </button>
    </div>
  );
}
