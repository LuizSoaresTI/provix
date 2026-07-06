'use client';

import { useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { useReactToPrint } from 'react-to-print';

export type HybridBoletoData = {
  invoice_id: string;
  client_name: string;
  client_document?: string;
  plan_name: string;
  plan_description?: string;
  description: string;
  amount: number;
  due_date: string;
  early_payment_discount?: number;
  amount_with_discount?: number | null;
  fine_percent: number;
  daily_interest_percent: number;
  pix_qrcode?: string;
  pix_qrcode_image?: string;
  provider_name?: string;
  provider_trade_name?: string;
  provider_cnpj?: string;
  provider_phone?: string;
  provider_whatsapp?: string;
  provider_email?: string;
  provider_logo?: string;
  provider_address?: string;
  boleto_address?: string;
  boleto_footer_message?: string;
  manual_settlement?: boolean;
};

type Props = {
  data: HybridBoletoData;
  onClose: () => void;
};

export function HybridBoletoModal({ data, onClose }: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Boleto-PIX-${String(data.invoice_id).slice(0, 8)}`,
    pageStyle: `
      @page {
        size: A4 portrait;
        margin: 12mm;
      }
      @media print {
        body {
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
      }
    `,
  });

  const formatDate = (d: string) =>
    d ? new Date(d).toLocaleDateString('pt-BR') : '—';

  const formatMoney = (v: number) =>
    `R$ ${parseFloat(String(v)).toFixed(2).replace('.', ',')}`;

  const displayName = data.provider_trade_name || data.provider_name || 'Provedor';

  const logoUrl = data.provider_logo
    ? String(data.provider_logo).startsWith('http')
      ? String(data.provider_logo)
      : `${typeof window !== 'undefined' ? window.location.origin : ''}${data.provider_logo}`
    : '';

  const copyPix = () => {
    if (!data.pix_qrcode) return;
    navigator.clipboard.writeText(data.pix_qrcode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-2xl max-h-[95vh] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800">
          <h3 className="font-semibold">Boleto PIX Hibrido</h3>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handlePrint()}
              className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium"
            >
              Imprimir
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm"
            >
              Fechar
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-4">
          <div
            ref={printRef}
            className="bg-white text-black p-8 max-w-[210mm] mx-auto"
            style={{ fontFamily: 'Arial, sans-serif', fontSize: '13px', lineHeight: '1.5' }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', borderBottom: '2px solid #333', paddingBottom: '16px', marginBottom: '20px' }}>
              {logoUrl && (
                <img src={logoUrl} alt="Logo" style={{ maxHeight: '60px', maxWidth: '120px', objectFit: 'contain' }} />
              )}
              <div>
                <div style={{ fontSize: '18px', fontWeight: 'bold' }}>{displayName}</div>
                {data.provider_cnpj && <div>CNPJ: {data.provider_cnpj}</div>}
                {data.provider_phone && <div>Tel: {data.provider_phone}</div>}
                {data.provider_whatsapp && <div>WhatsApp: {data.provider_whatsapp}</div>}
                {data.provider_email && <div>{data.provider_email}</div>}
              </div>
            </div>

            <div style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '16px' }}>BOLETO DE COBRANCA</div>

            <div style={{ marginBottom: '16px' }}>
              <div><strong>Cliente:</strong> {data.client_name}</div>
              {data.client_document && <div><strong>CPF/CNPJ:</strong> {data.client_document}</div>}
              <div><strong>Plano:</strong> {data.plan_name}</div>
              <div><strong>Descricao:</strong> {data.description}</div>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <div style={{ fontSize: '20px', fontWeight: 'bold' }}>Valor: {formatMoney(data.amount)}</div>
              <div><strong>Vencimento:</strong> {formatDate(data.due_date)}</div>
              {data.early_payment_discount && data.early_payment_discount > 0 && (
                <>
                  <div><strong>Desconto ate o vencimento:</strong> {formatMoney(data.early_payment_discount)}</div>
                  {data.amount_with_discount != null && (
                    <div><strong>Valor com desconto:</strong> {formatMoney(data.amount_with_discount)}</div>
                  )}
                </>
              )}
            </div>

            <div style={{ marginBottom: '16px', padding: '12px', background: '#f5f5f5', borderRadius: '4px' }}>
              <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>Apos o vencimento:</div>
              <div>Multa: {data.fine_percent}% + Juros: {data.daily_interest_percent}% ao dia</div>
            </div>

            <div style={{ borderTop: '1px solid #ccc', paddingTop: '16px', marginBottom: '16px' }}>
              <div style={{ fontWeight: 'bold', marginBottom: '12px' }}>PAGUE COM PIX</div>
              <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
                {data.pix_qrcode_image && (
                  <img src={data.pix_qrcode_image} alt="QR Code PIX" style={{ width: '140px', height: '140px' }} />
                )}
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>Copia e cola:</div>
                  <div style={{ fontSize: '10px', wordBreak: 'break-all', fontFamily: 'monospace', background: '#f9f9f9', padding: '8px', border: '1px solid #ddd' }}>
                    {data.pix_qrcode || '—'}
                  </div>
                </div>
              </div>
            </div>

            <div style={{ borderTop: '1px solid #ccc', paddingTop: '16px' }}>
              <div style={{ fontWeight: 'bold', marginBottom: '8px' }}>Ou pague presencialmente em nossa loja:</div>
              <div>{data.boleto_address || data.provider_address || '—'}</div>
              {data.boleto_footer_message && (
                <div style={{ marginTop: '12px', fontSize: '12px', color: '#555' }}>{data.boleto_footer_message}</div>
              )}
              {data.manual_settlement && (
                <div style={{ marginTop: '12px', fontSize: '11px', color: '#666' }}>
                  Apos o pagamento, envie o comprovante. A baixa sera realizada manualmente.
                </div>
              )}
            </div>
          </div>

          {data.pix_qrcode && (
            <div className="mt-4 flex gap-2 no-print">
              <input
                readOnly
                value={data.pix_qrcode}
                className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-xs font-mono bg-gray-50"
              />
              <button
                type="button"
                onClick={copyPix}
                className="px-3 py-2 border border-gray-200 rounded-lg text-sm flex items-center gap-1"
              >
                <Copy size={14} />
                {copied ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          )}
        </div>
      </div>

    </div>
  );
}
