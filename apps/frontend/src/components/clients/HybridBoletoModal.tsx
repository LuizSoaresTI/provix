'use client';

import { useEffect, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { getHybridBoletoPdf } from '@/lib/api';
import { formatDateBr } from '@/lib/format-date';

export type HybridBoletoData = {
  invoice_id: string;
  client_name: string;
  client_document?: string;
  client_address?: string;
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
  clientId: string;
  onClose: () => void;
};

export function HybridBoletoModal({ data, clientId, onClose }: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement>(null);
  const [copied, setCopied] = useState(false);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState('');

  useEffect(() => {
    return () => {
      if (pdfUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(pdfUrl);
      }
    };
  }, [pdfUrl]);

  const closePdfViewer = () => {
    if (pdfUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(pdfUrl);
    }
    setPdfUrl(null);
    setPdfError('');
  };

  const handlePrintPdf = async () => {
    setLoadingPdf(true);
    setPdfError('');
    try {
      const response = await getHybridBoletoPdf(clientId, data.invoice_id);
      const blob =
        response.data instanceof Blob
          ? response.data
          : new Blob([response.data], { type: 'application/pdf' });

      if (blob.type.includes('json') || blob.size < 50) {
        const text = await blob.text();
        let message = 'Nao foi possivel gerar o PDF do boleto. Tente novamente.';
        try {
          const parsed = JSON.parse(text) as { message?: string };
          if (parsed.message) message = parsed.message;
        } catch {
          /* resposta nao-JSON */
        }
        setPdfError(message);
        return;
      }

      if (pdfUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(pdfUrl);
      }
      setPdfUrl(URL.createObjectURL(blob));
    } catch {
      setPdfError('Nao foi possivel gerar o PDF do boleto. Tente novamente.');
    } finally {
      setLoadingPdf(false);
    }
  };

  const handlePrintLoadedPdf = () => {
    try {
      pdfIframeRef.current?.contentWindow?.print();
    } catch {
      setPdfError('Use o botao Imprimir do visualizador de PDF abaixo.');
    }
  };

  const handleDownloadPdf = () => {
    if (!pdfUrl) return;
    const anchor = document.createElement('a');
    anchor.href = pdfUrl;
    anchor.download = `boleto-pix-${String(data.invoice_id).slice(0, 8)}.pdf`;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const formatDate = (d: string) => formatDateBr(d);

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
              onClick={handlePrintPdf}
              disabled={loadingPdf}
              className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50"
            >
              {loadingPdf ? 'Gerando PDF...' : pdfUrl ? 'Atualizar PDF' : 'Imprimir'}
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
          {pdfError && (
            <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
              {pdfError}
            </p>
          )}

          {pdfUrl && (
            <div className="mb-4 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
              <div className="flex flex-wrap gap-2 p-3 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#0a0a0a]">
                <button
                  type="button"
                  onClick={handlePrintLoadedPdf}
                  className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium"
                >
                  Imprimir PDF
                </button>
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 border border-[#DC2626] text-[#DC2626] rounded-lg text-sm font-medium hover:bg-red-50 dark:hover:bg-red-950"
                >
                  Abrir em nova aba
                </a>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm font-medium"
                >
                  Baixar PDF
                </button>
                <button
                  type="button"
                  onClick={closePdfViewer}
                  className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm"
                >
                  Ocultar PDF
                </button>
              </div>
              <iframe
                ref={pdfIframeRef}
                title="Boleto PDF"
                src={pdfUrl}
                className="w-full bg-white"
                style={{ height: '420px' }}
              />
            </div>
          )}

          <div
            ref={printRef}
            className="bg-white text-black mx-auto"
            style={{
              fontFamily: 'Arial, sans-serif',
              fontSize: '9px',
              lineHeight: '1.35',
              width: '20cm',
              height: '8cm',
              padding: '4mm',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {logoUrl && (
                <img src={logoUrl} alt="Logo" style={{ maxHeight: '32px', maxWidth: '52px', objectFit: 'contain', flexShrink: 0 }} />
              )}
              <div>
                <div style={{ fontSize: '12px', fontWeight: 'bold', lineHeight: 1.2 }}>{displayName}</div>
                <div style={{ fontSize: '9px', lineHeight: 1.3 }}>
                  {data.provider_cnpj && <>CNPJ: {data.provider_cnpj}</>}
                  {data.provider_cnpj && data.provider_phone && ' · '}
                  {data.provider_phone && <>Tel: {data.provider_phone}</>}
                </div>
              </div>
            </div>
            <div style={{ borderTop: '1.5px solid #333', marginBottom: '4px' }} />

            <div style={{ display: 'flex', gap: '16px', flex: 1, alignItems: 'stretch' }}>
              <div style={{ flex: 1.7, fontSize: '9px', lineHeight: '1.5' }}>
                <div style={{ fontSize: '9px', fontWeight: 'bold', marginBottom: '3px' }}>
                  BOLETO DE COBRANCA
                </div>
                <div><strong>Cliente:</strong> {data.client_name}</div>
                {data.client_document && <div><strong>CPF/CNPJ:</strong> {data.client_document}</div>}
                <div><strong>Plano:</strong> {data.plan_name}</div>
                {data.client_address && <div><strong>Endereco:</strong> {data.client_address}</div>}
                <div><strong>Ref:</strong> {data.description}</div>
                <div style={{ color: '#555' }}>
                  Multa {data.fine_percent}% + Juros {data.daily_interest_percent}% a.d. apos vencimento
                </div>
              </div>

              <div style={{ width: '130px', flexShrink: 0, textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                <div style={{ fontSize: '16px', fontWeight: 'bold' }}>{formatMoney(data.amount)}</div>
                <div style={{ fontSize: '9px' }}>
                  <strong>Vencimento:</strong><br />{formatDate(data.due_date)}
                </div>
                {data.early_payment_discount && data.early_payment_discount > 0 && (
                  <div style={{ fontSize: '8px' }}>
                    Desconto: {formatMoney(data.early_payment_discount)}
                    {data.amount_with_discount != null && <> · Com desc.: {formatMoney(data.amount_with_discount)}</>}
                  </div>
                )}
                <div style={{ border: '1px solid #ddd', borderRadius: '4px', padding: '5px', textAlign: 'center', marginTop: '2px' }}>
                  {data.pix_qrcode_image && (
                    <img src={data.pix_qrcode_image} alt="QR Code PIX" style={{ width: '72px', height: '72px' }} />
                  )}
                  <div style={{ fontSize: '6px', fontWeight: 'bold', marginTop: '3px' }}>PAGUE COM PIX</div>
                </div>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '8px', fontWeight: 'bold', marginBottom: '2px' }}>Copia e cola:</div>
              <div style={{ fontSize: '7px', wordBreak: 'break-all', fontFamily: 'monospace', background: '#f9f9f9', padding: '4px', border: '1px solid #ddd' }}>
                {data.pix_qrcode || '—'}
              </div>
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
