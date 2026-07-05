'use client';

import { assetUrl, clearPortalSession, formatCpfCnpj } from '@/lib/portal-utils';
import { useRouter } from 'next/navigation';
import { usePortal } from './PortalContext';

export default function PortalHeader() {
  const router = useRouter();
  const { slug, data } = usePortal();
  const client = data?.client;

  const providerName = client?.provider_trade_name || client?.provider_name || slug;
  const providerLogo = assetUrl(client?.provider_logo);
  const clientName = client?.client_name || '';
  const cpfCnpj = client?.cpf_cnpj ? formatCpfCnpj(client.cpf_cnpj) : '';

  const initials = clientName
    .split(' ')
    .map((n: string) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleLogout = () => {
    clearPortalSession(slug);
    router.push(`/${slug}/central/login`);
  };

  return (
    <header
      style={{
        background: '#111318',
        padding: '14px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottom: '0.5px solid rgba(255,255,255,0.07)',
        position: 'sticky',
        top: 0,
        zIndex: 50,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        {providerLogo ? (
          <img
            src={providerLogo}
            style={{ height: '44px', width: 'auto', maxWidth: '160px', objectFit: 'contain' }}
            alt={providerName}
          />
        ) : (
          <div
            style={{
              width: '36px',
              height: '36px',
              background: '#DC2626',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontWeight: 500,
              fontSize: '14px',
            }}
          >
            {providerName?.substring(0, 2).toUpperCase()}
          </div>
        )}
        <div>
          <div style={{ color: '#fff', fontSize: '14px', fontWeight: 500 }}>{providerName}</div>
          <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: '11px' }}>Central do Cliente</div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div className="portal-header-client-text" style={{ textAlign: 'right' }}>
          <div style={{ color: '#fff', fontSize: '13px', fontWeight: 500 }}>{clientName}</div>
          <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: '11px' }}>{cpfCnpj}</div>
        </div>
        <div
          style={{
            width: '34px',
            height: '34px',
            background: '#F97316',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            fontSize: '12px',
            fontWeight: 500,
          }}
        >
          {initials || 'CL'}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          style={{
            background: 'rgba(255,255,255,0.06)',
            border: '0.5px solid rgba(255,255,255,0.12)',
            color: 'rgba(255,255,255,0.6)',
            padding: '6px 12px',
            borderRadius: '6px',
            fontSize: '12px',
            cursor: 'pointer',
          }}
        >
          Sair
        </button>
      </div>
    </header>
  );
}
