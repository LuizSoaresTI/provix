'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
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

export default function PortalInvoicesContent() {
  const searchParams = useSearchParams();
  const { data } = usePortal();
  const [pixInvoice, setPixInvoice] = useState<any>(null);
  const [boletoInvoice, setBoletoInvoice] = useState<any>(null);
  const [receiptId, setReceiptId] = useState<number | null>(null);

  const invoices = (data?.all_invoices || data?.invoices || []).filter((inv: any) =>
    isVisiblePortalInvoice(String(inv?.status || '')),
  );

  useEffect(() => {
    const id = searchParams.get('receipt');
    if (id) setReceiptId(Number(id));
  }, [searchParams]);

  return (
    <>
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
          <i className="ti ti-file-invoice" style={{ color: '#F97316', fontSize: '16px' }} aria-hidden="true" />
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
