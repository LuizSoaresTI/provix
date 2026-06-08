'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createPortalApi } from '@/lib/portal-api';
import { fmtDate } from '@/lib/portal-utils';

const statusMap: Record<string, { label: string; style: React.CSSProperties }> = {
  open: { label: 'Aberto', style: { background: '#fefce8', color: '#ca8a04', border: '0.5px solid #fde047' } },
  in_progress: { label: 'Em andamento', style: { background: '#eff6ff', color: '#2563eb', border: '0.5px solid #93c5fd' } },
  closed: { label: 'Fechado', style: { background: '#dcfce7', color: '#16a34a', border: '0.5px solid #86efac' } },
};

export default function PortalTicketsPage() {
  const { slug } = useParams<{ slug: string }>();
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    const api = createPortalApi(slug);
    api
      .get(`/portal/${slug}/tickets`)
      .then((r) => setTickets(r.data))
      .catch(() => setTickets([]))
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <div
      style={{
        background: '#fff',
        border: '0.5px solid #e5e7eb',
        borderRadius: '12px',
        padding: '18px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '14px',
        }}
      >
        <div
          style={{
            color: '#111',
            fontSize: '13px',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <i className="ti ti-headset" style={{ color: '#F97316', fontSize: '16px' }} aria-hidden="true" />
          Meus Chamados
        </div>
        <Link
          href={`/${slug}/central/chamados/novo`}
          style={{
            background: '#F97316',
            color: '#fff',
            padding: '6px 12px',
            borderRadius: '8px',
            fontSize: '12px',
            fontWeight: 500,
            textDecoration: 'none',
          }}
        >
          Novo chamado
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin text-[#DC2626]" size={24} />
        </div>
      ) : tickets.length === 0 ? (
        <p style={{ color: '#9ca3af', fontSize: '13px' }}>Nenhum chamado aberto</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {tickets.map((t) => {
            const st = statusMap[t.status] || { label: t.status, style: {} };
            return (
              <div
                key={t.id}
                style={{
                  border: '0.5px solid #f3f4f6',
                  borderRadius: '10px',
                  padding: '14px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                  <div>
                    <div style={{ color: '#9ca3af', fontSize: '11px' }}>#{t.number}</div>
                    <div style={{ color: '#111', fontSize: '14px', fontWeight: 500 }}>{t.title}</div>
                  </div>
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 500,
                      padding: '2px 8px',
                      borderRadius: '20px',
                      height: 'fit-content',
                      ...st.style,
                    }}
                  >
                    {st.label}
                  </span>
                </div>
                <div style={{ color: '#6b7280', fontSize: '12px', marginTop: '8px' }}>
                  Aberto em {fmtDate(t.opened_at)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
