'use client';

import { hasPortalBoleto, hasPortalPix } from '@/lib/portal-utils';

type Invoice = {
  id?: number;
  payment_method?: string | null;
  gateway?: string | null;
  gateway_charge_id?: string | number | null;
  boleto_barcode?: string | null;
  boleto_link?: string | null;
  boleto_pdf?: string | null;
  pix_qrcode?: string | null;
};

type Props = {
  invoice: Invoice;
  onBoleto: () => void;
  onPix: () => void;
  variant?: 'card' | 'table';
};

const cardBtnStyle: React.CSSProperties = {
  flex: 1,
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
};

const tableBtnStyle: React.CSSProperties = {
  background: '#f8f9fa',
  border: '0.5px solid #e5e7eb',
  color: '#374151',
  padding: '4px 10px',
  borderRadius: '6px',
  fontSize: '11px',
  cursor: 'pointer',
};

export default function PortalInvoicePayActions({
  invoice,
  onBoleto,
  onPix,
  variant = 'card',
}: Props) {
  const showBoleto = hasPortalBoleto(invoice);
  const showPix = hasPortalPix(invoice);

  if (!showBoleto && !showPix) {
    return variant === 'table' ? (
      <span style={{ color: '#9ca3af', fontSize: '11px' }}>—</span>
    ) : null;
  }

  if (variant === 'table') {
    return (
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {showBoleto && (
          <button type="button" onClick={onBoleto} style={tableBtnStyle}>
            Boleto
          </button>
        )}
        {showPix && (
          <button type="button" onClick={onPix} style={tableBtnStyle}>
            PIX
          </button>
        )}
      </div>
    );
  }

  if (showBoleto && showPix) {
    return (
      <div style={{ display: 'flex', gap: '8px' }}>
        <button type="button" onClick={onBoleto} style={cardBtnStyle}>
          <i className="ti ti-file-invoice" style={{ fontSize: '14px' }} aria-hidden="true" />
          Ver Boleto
        </button>
        <button type="button" onClick={onPix} style={cardBtnStyle}>
          <i className="ti ti-qrcode" style={{ fontSize: '14px' }} aria-hidden="true" />
          Pagar com PIX
        </button>
      </div>
    );
  }

  const singleAction = showBoleto ? onBoleto : onPix;
  const singleLabel = showBoleto ? 'Ver Boleto' : 'Pagar com PIX';
  const singleIcon = showBoleto ? 'ti-file-invoice' : 'ti-qrcode';

  return (
    <button
      type="button"
      onClick={singleAction}
      style={{ ...cardBtnStyle, width: '100%', flex: 'unset' }}
    >
      <i className={`ti ${singleIcon}`} style={{ fontSize: '14px' }} aria-hidden="true" />
      {singleLabel}
    </button>
  );
}
