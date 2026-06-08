'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getPortalContracts } from '@/lib/portal-api';
import { fmtDate } from '@/lib/portal-utils';

const statusLabels: Record<string, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  suspended: 'Suspenso',
  cancelled: 'Cancelado',
};

const statusColors: Record<string, { bg: string; color: string; border: string }> = {
  active: { bg: '#dcfce7', color: '#16a34a', border: '#86efac' },
  inactive: { bg: '#f3f4f6', color: '#6b7280', border: '#d1d5db' },
  suspended: { bg: '#fff7ed', color: '#c2440a', border: '#fed7aa' },
  cancelled: { bg: '#fef2f2', color: '#b91c1c', border: '#fca5a5' },
};

const gatewayLabels: Record<string, string> = {
  efi: 'Gerencianet Efi',
  asaas: 'Asaas',
  internal: 'Cobranca Interna',
};

const paymentTypeLabels: Record<string, string> = {
  boleto: 'Boleto',
  carne: 'Carne',
  pix: 'PIX',
};

const contractTypeLabels: Record<string, string> = {
  residencial: 'Residencial',
  residencial_comodato: 'Residencial Comodato',
  empresarial: 'Empresarial',
};

export default function ContratosPage() {
  const { slug } = useParams<{ slug: string }>();
  const [contracts, setContracts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPassword, setShowPassword] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (!slug) return;
    getPortalContracts(slug)
      .then(({ data }) => setContracts(data))
      .finally(() => setLoading(false));
  }, [slug]);

  const togglePassword = (contractId: number) => {
    setShowPassword((prev) => ({ ...prev, [contractId]: !prev[contractId] }));
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}>
        Carregando contratos...
      </div>
    );
  }

  return (
    <div>
      <h2 style={{ fontSize: '16px', fontWeight: 500, color: '#111', marginBottom: '20px' }}>
        Meus Contratos
      </h2>

      {contracts.length === 0 ? (
        <div
          style={{
            background: '#fff',
            border: '0.5px solid #e5e7eb',
            borderRadius: '12px',
            padding: '32px',
            textAlign: 'center',
            color: '#9ca3af',
            fontSize: '13px',
          }}
        >
          Nenhum contrato encontrado.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {contracts.map((ct) => {
            const statusStyle = statusColors[ct.status] || statusColors.inactive;
            const isActive = ct.status === 'active';

            return (
              <div
                key={ct.id}
                style={{
                  background: '#fff',
                  border: '0.5px solid #e5e7eb',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  opacity: ct.status === 'cancelled' ? 0.7 : 1,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 18px',
                    borderBottom: '0.5px solid #f3f4f6',
                    background: '#f9fafb',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div
                      style={{
                        width: '32px',
                        height: '32px',
                        background: isActive ? '#F97316' : '#e5e7eb',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: isActive ? '#fff' : '#6b7280',
                        fontSize: '12px',
                        fontWeight: 500,
                      }}
                    >
                      #{ct.id}
                    </div>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 500, color: '#111' }}>
                        {contractTypeLabels[ct.type] || ct.type || 'Contrato'}
                      </div>
                      <div style={{ fontSize: '11px', color: '#9ca3af' }}>
                        {ct.plan_name} · {ct.download_speed}/{ct.upload_speed} Mbps
                      </div>
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 500,
                      padding: '3px 10px',
                      borderRadius: '20px',
                      background: statusStyle.bg,
                      color: statusStyle.color,
                      border: `0.5px solid ${statusStyle.border}`,
                    }}
                  >
                    {statusLabels[ct.status] || ct.status}
                  </span>
                </div>

                <div style={{ padding: '16px 18px' }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '0',
                    }}
                  >
                    {[
                      ['Valor', `R$ ${parseFloat(ct.plan_price).toFixed(2).replace('.', ',')}`],
                      ['Vencimento', ct.due_day ? `Dia ${ct.due_day}` : '—'],
                      ['Ativacao', ct.start_date ? fmtDate(ct.start_date) : '—'],
                      ['Gateway', ct.gateway ? gatewayLabels[ct.gateway] || ct.gateway : '—'],
                      [
                        'Pagamento',
                        ct.payment_type
                          ? paymentTypeLabels[ct.payment_type] || ct.payment_type
                          : '—',
                      ],
                      ['NAS', ct.nas_name || '—'],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        style={{
                          padding: '8px 0',
                          borderBottom: '0.5px solid #f9fafb',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '2px',
                        }}
                      >
                        <span
                          style={{
                            color: '#9ca3af',
                            fontSize: '10px',
                            textTransform: 'uppercase',
                            letterSpacing: '0.5px',
                          }}
                        >
                          {label}
                        </span>
                        <span style={{ color: '#111', fontSize: '13px', fontWeight: 500 }}>
                          {value}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div
                    style={{
                      marginTop: '12px',
                      background: '#f8f9fa',
                      borderRadius: '8px',
                      padding: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#9ca3af',
                        fontWeight: 500,
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px',
                        marginBottom: '4px',
                      }}
                    >
                      Dados de Conexao PPPoE
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span style={{ color: '#6b7280', fontSize: '12px' }}>Login</span>
                      <span
                        style={{
                          fontFamily: 'monospace',
                          fontSize: '13px',
                          color: '#111',
                          fontWeight: 500,
                          background: '#fff',
                          padding: '3px 10px',
                          borderRadius: '6px',
                          border: '0.5px solid #e5e7eb',
                        }}
                      >
                        {ct.pppoe_username || '—'}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span style={{ color: '#6b7280', fontSize: '12px' }}>Senha</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          style={{
                            fontFamily: 'monospace',
                            fontSize: '13px',
                            color: '#111',
                            fontWeight: 500,
                            background: '#fff',
                            padding: '3px 10px',
                            borderRadius: '6px',
                            border: '0.5px solid #e5e7eb',
                            minWidth: '80px',
                            textAlign: 'center',
                          }}
                        >
                          {showPassword[ct.id] ? ct.pppoe_password : '••••••••'}
                        </span>
                        <button
                          type="button"
                          onClick={() => togglePassword(ct.id)}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            color: '#9ca3af',
                            padding: '4px',
                          }}
                        >
                          <i
                            className={`ti ${showPassword[ct.id] ? 'ti-eye-off' : 'ti-eye'}`}
                            style={{ fontSize: '14px' }}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
