'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import PortalPixModal from '@/components/portal/PortalPixModal';
import PortalBoletoModal from '@/components/portal/PortalBoletoModal';
import PortalReceiptModal from '@/components/portal/PortalReceiptModal';
import { usePortal } from '@/components/portal/PortalContext';
import { fmtDate, fmtMoneyPlain, fmtMonthYear, invoiceStatusLabel, invoiceStatusStyle, isPayableInvoiceStatus, isVisiblePortalInvoice } from '@/lib/portal-utils';

function openPayModal(
  invoice: any,
  setPix: (v: any) => void,
  setBoleto: (v: any) => void,
) {
  if (invoice.payment_method === 'boleto' || (invoice.boleto_barcode && !invoice.pix_qrcode)) {
    setBoleto(invoice);
  } else {
    setPix(invoice);
  }
}

const contractStatusLabels: Record<string, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  suspended: 'Suspenso',
  cancelled: 'Cancelado',
};

const contractStatusStyle = (status: string): React.CSSProperties => {
  const map: Record<string, React.CSSProperties> = {
    active: { background: '#dcfce7', color: '#16a34a', border: '0.5px solid #86efac' },
    inactive: { background: '#f3f4f6', color: '#6b7280', border: '0.5px solid #d1d5db' },
    suspended: { background: '#fff7ed', color: '#c2440a', border: '0.5px solid #fed7aa' },
    cancelled: { background: '#fef2f2', color: '#b91c1c', border: '0.5px solid #fca5a5' },
  };
  return map[status] || map.inactive;
};

export default function PortalDashboardPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const { data } = usePortal();
  const [pixInvoice, setPixInvoice] = useState<any>(null);
  const [boletoInvoice, setBoletoInvoice] = useState<any>(null);
  const [receiptId, setReceiptId] = useState<number | null>(null);

  if (!data) {
    return (
      <div className="text-center text-sm text-gray-500">
        Nao foi possivel carregar seus dados.
      </div>
    );
  }

  const client = data.client;
  const contracts = data.contracts || [];
  const pending = data.pending_invoice;
  const invoices = (data.all_invoices || data.invoices || []).filter((inv: any) =>
    isVisiblePortalInvoice(String(inv?.status || '')),
  );
  const boletoTarget =
    pending ||
    invoices.find((i: any) => isPayableInvoiceStatus(i.status));
  const isOnline = client.connection_status === 'online';

  return (
    <>
      {/* Card status conexao */}
      <div
        className="portal-connection-card"
        style={{
          background: '#fff',
          border: '0.5px solid #e5e7eb',
          borderRadius: '12px',
          padding: '20px',
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              background: isOnline ? '#dcfce7' : '#fef2f2',
              borderRadius: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <i
              className="ti ti-wifi"
              style={{ color: isOnline ? '#16a34a' : '#DC2626', fontSize: '22px' }}
              aria-hidden="true"
            />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span style={{ color: '#111', fontSize: '15px', fontWeight: 500 }}>
                {isOnline ? 'Conexao Ativa' : 'Sem Conexao'}
              </span>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 500,
                  padding: '2px 8px',
                  borderRadius: '20px',
                  ...(isOnline
                    ? { background: '#dcfce7', color: '#16a34a', border: '0.5px solid #86efac' }
                    : { background: '#fef2f2', color: '#DC2626', border: '0.5px solid #fca5a5' }),
                }}
              >
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>
            <div style={{ color: '#6b7280', fontSize: '12px' }}>
              Plano {client.plan_name}
              {client.connection_ip && ` · IP: ${client.connection_ip}`}
            </div>
            <Link
              href={`/${slug}/central/contratos`}
              style={{
                fontSize: '11px',
                color: '#F97316',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                marginTop: '4px',
              }}
            >
              Ver contratos
              <i className="ti ti-arrow-right" style={{ fontSize: '12px' }} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="portal-connection-speed" style={{ textAlign: 'right' }}>
          <div style={{ color: '#6b7280', fontSize: '11px', marginBottom: '2px' }}>Velocidade</div>
          <div style={{ color: '#111', fontSize: '13px', fontWeight: 500 }}>
            {client.download_speed} Mbps / {client.upload_speed} Mbps
          </div>
        </div>
      </div>

      {/* Contratos e faturas */}
      <div
        style={{
          color: '#111',
          fontSize: '13px',
          fontWeight: 500,
          marginBottom: '12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <i className="ti ti-file-text" style={{ color: '#F97316', fontSize: '16px' }} aria-hidden="true" />
          Meus Contratos
        </span>
        <Link
          href={`/${slug}/central/contratos`}
          style={{ fontSize: '11px', color: '#F97316', textDecoration: 'none' }}
        >
          Ver detalhes
        </Link>
      </div>

      <div className="contracts-billing-grid">
        {contracts.length === 0 ? (
          <div
            style={{
              background: '#fff',
              border: '0.5px solid #e5e7eb',
              borderRadius: '12px',
              padding: '24px',
              textAlign: 'center',
              color: '#9ca3af',
              fontSize: '13px',
            }}
          >
            Nenhum contrato encontrado
          </div>
        ) : (
          contracts.map((ct: any) => {
            const ctPending = ct.pending_invoice;
            const ctLastPaid = ct.last_paid;
            const canPay = ct.status !== 'cancelled' && ct.status !== 'inactive';

            return (
              <div
                key={ct.id}
                style={{
                  background: '#fff',
                  border: '0.5px solid #e5e7eb',
                  borderRadius: '12px',
                  padding: '18px',
                  position: 'relative',
                  overflow: 'hidden',
                  opacity: ct.status === 'cancelled' ? 0.75 : 1,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: '3px',
                    background: ctPending ? '#ca8a04' : '#16a34a',
                    borderRadius: '12px 12px 0 0',
                  }}
                />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: '12px',
                    gap: '8px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 500, color: '#111' }}>
                      Contrato #{ct.id}
                    </div>
                    <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>
                      {ct.plan_name}
                      {ct.pppoe_username && ` · ${ct.pppoe_username}`}
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 500,
                      padding: '2px 8px',
                      borderRadius: '20px',
                      flexShrink: 0,
                      ...contractStatusStyle(ct.status),
                    }}
                  >
                    {contractStatusLabels[ct.status] || ct.status}
                  </span>
                </div>

                <div
                  style={{
                    color: '#6b7280',
                    fontSize: '10px',
                    fontWeight: 500,
                    textTransform: 'uppercase',
                    letterSpacing: '0.6px',
                    marginBottom: '8px',
                  }}
                >
                  Fatura em Aberto
                </div>

                {ctPending && canPay ? (
                  <>
                    <div style={{ fontSize: '24px', fontWeight: 500, color: '#111', marginBottom: '4px' }}>
                      R$ {fmtMoneyPlain(ctPending.amount)}
                    </div>
                    <div
                      style={{
                        color: ctPending.status === 'overdue' ? '#DC2626' : '#ca8a04',
                        fontSize: '12px',
                        fontWeight: 500,
                        marginBottom: '12px',
                      }}
                    >
                      Vence em {fmtDate(ctPending.due_date)}
                    </div>
                    <button
                      type="button"
                      onClick={() => openPayModal(ctPending, setPixInvoice, setBoletoInvoice)}
                      style={{
                        width: '100%',
                        background: '#F97316',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '8px',
                        padding: '8px',
                        fontSize: '13px',
                        fontWeight: 500,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                      }}
                    >
                      <i className="ti ti-qrcode" style={{ fontSize: '14px' }} aria-hidden="true" />
                      {ctPending.payment_method === 'boleto' ? 'Ver Boleto' : 'Pagar com PIX'}
                    </button>
                  </>
                ) : (
                  <div style={{ color: '#16a34a', fontSize: '13px', marginBottom: '12px' }}>
                    {canPay ? 'Nenhuma fatura pendente' : 'Contrato sem cobranca ativa'}
                  </div>
                )}

                {ctLastPaid && (
                  <div
                    style={{
                      marginTop: '12px',
                      paddingTop: '12px',
                      borderTop: '0.5px solid #f3f4f6',
                    }}
                  >
                    <div style={{ color: '#6b7280', fontSize: '10px', marginBottom: '4px' }}>
                      Ultimo pagamento: R$ {fmtMoneyPlain(ctLastPaid.amount)} em{' '}
                      {fmtDate(ctLastPaid.paid_at)}
                    </div>
                    <button
                      type="button"
                      onClick={() => setReceiptId(ctLastPaid.id)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#F97316',
                        fontSize: '11px',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      Ver comprovante
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Acoes rapidas */}
      <div
        style={{
          background: '#fff',
          border: '0.5px solid #e5e7eb',
          borderRadius: '12px',
          padding: '18px',
          marginBottom: '16px',
        }}
      >
        <div
          style={{
            color: '#111',
            fontSize: '13px',
            fontWeight: 500,
            marginBottom: '14px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <i className="ti ti-bolt" style={{ color: '#F97316', fontSize: '16px' }} aria-hidden="true" />
          Acoes Rapidas
        </div>
        <div className="quick-actions-grid">
          {[
            {
              icon: 'ti-file-invoice',
              color: '#F97316',
              bg: '#fff5ee',
              label: 'Segunda Via',
              onClick: () => boletoTarget && setBoletoInvoice(boletoTarget),
            },
            {
              icon: 'ti-headset',
              color: '#DC2626',
              bg: '#fef2f2',
              label: 'Abrir Chamado',
              onClick: () => router.push(`/${slug}/central/chamados/novo`),
            },
            {
              icon: 'ti-history',
              color: '#2563eb',
              bg: '#eff6ff',
              label: 'Historico',
              onClick: () => router.push(`/${slug}/central/faturas`),
            },
            {
              icon: 'ti-wifi',
              color: '#7c3aed',
              bg: '#f5f3ff',
              label: 'Meu WiFi',
              disabled: true,
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              disabled={item.disabled}
              style={{
                background: '#f8f9fa',
                border: '0.5px solid #e5e7eb',
                borderRadius: '10px',
                padding: '14px 8px',
                cursor: item.disabled ? 'not-allowed' : 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '6px',
                opacity: item.disabled ? 0.5 : 1,
              }}
            >
              <div style={{ background: item.bg, borderRadius: '8px', padding: '8px' }}>
                <i
                  className={`ti ${item.icon}`}
                  style={{ color: item.color, fontSize: '18px' }}
                  aria-hidden="true"
                />
              </div>
              <span style={{ color: '#374151', fontSize: '11px', textAlign: 'center' }}>
                {item.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Tabela historico */}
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
            color: '#111',
            fontSize: '13px',
            fontWeight: 500,
            marginBottom: '14px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <i className="ti ti-history" style={{ color: '#F97316', fontSize: '16px' }} aria-hidden="true" />
          Historico de Faturas
        </div>
        <div className="portal-table-wrap">
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '520px' }}>
            <thead>
              <tr>
                {['Contrato', 'Referencia', 'Valor', 'Vencimento', 'Status', ''].map((h) => (
                  <th
                    key={h}
                    style={{
                      textAlign: 'left',
                      padding: '8px 10px',
                      color: '#9ca3af',
                      fontSize: '10px',
                      fontWeight: 500,
                      textTransform: 'uppercase',
                      letterSpacing: '0.6px',
                      borderBottom: '0.5px solid #f3f4f6',
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv: any) => (
                <tr key={inv.id} style={{ borderBottom: '0.5px solid #f9fafb' }}>
                  <td style={{ padding: '10px', color: '#6b7280', fontSize: '12px' }}>
                    #{inv.contract_id}
                    {inv.plan_name ? ` · ${inv.plan_name}` : ''}
                  </td>
                  <td style={{ padding: '10px', color: '#374151', fontSize: '13px' }}>
                    {fmtMonthYear(inv.due_date)}
                  </td>
                  <td style={{ padding: '10px', color: '#111', fontSize: '13px', fontWeight: 500 }}>
                    R$ {fmtMoneyPlain(inv.amount)}
                  </td>
                  <td style={{ padding: '10px', color: '#6b7280', fontSize: '13px' }}>
                    {fmtDate(inv.due_date)}
                  </td>
                  <td style={{ padding: '10px' }}>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 500,
                        padding: '2px 8px',
                        borderRadius: '20px',
                        ...invoiceStatusStyle(inv.status),
                      }}
                    >
                      {invoiceStatusLabel(inv.status)}
                    </span>
                  </td>
                  <td style={{ padding: '10px' }}>
                    {inv.status === 'paid' ? (
                      <button
                        type="button"
                        onClick={() => setReceiptId(inv.id)}
                        style={{
                          background: '#f8f9fa',
                          border: '0.5px solid #e5e7eb',
                          color: '#374151',
                          padding: '4px 10px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          cursor: 'pointer',
                        }}
                      >
                        Comprovante
                      </button>
                    ) : isPayableInvoiceStatus(inv.status) ? (
                      <button
                        type="button"
                        onClick={() => openPayModal(inv, setPixInvoice, setBoletoInvoice)}
                        style={{
                          background: '#f8f9fa',
                          border: '0.5px solid #e5e7eb',
                          color: '#374151',
                          padding: '4px 10px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          cursor: 'pointer',
                        }}
                      >
                        Pagar
                      </button>
                    ) : (
                      <span style={{ color: '#9ca3af', fontSize: '11px' }}>—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {invoices.length === 0 && (
          <p style={{ color: '#9ca3af', fontSize: '13px', marginTop: '8px' }}>
            Nenhuma fatura encontrada
          </p>
        )}
        {invoices.length > 0 && (
          <Link
            href={`/${slug}/central/faturas`}
            style={{
              display: 'block',
              marginTop: '12px',
              textAlign: 'center',
              fontSize: '12px',
              color: '#DC2626',
            }}
          >
            Ver historico completo
          </Link>
        )}
      </div>

      {pixInvoice && (
        <PortalPixModal invoice={pixInvoice} onClose={() => setPixInvoice(null)} />
      )}
      {boletoInvoice && (
        <PortalBoletoModal invoice={boletoInvoice} onClose={() => setBoletoInvoice(null)} />
      )}
      {receiptId && (
        <PortalReceiptModal invoiceId={receiptId} onClose={() => setReceiptId(null)} />
      )}
    </>
  );
}
