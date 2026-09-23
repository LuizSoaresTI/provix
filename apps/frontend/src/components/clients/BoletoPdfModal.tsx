'use client';

import { useEffect, useState } from 'react';
import { Copy, Download, X } from 'lucide-react';
import { getClientBillingInvoice } from '@/lib/api';
import { boletoPdfSourceFromInvoice, downloadPdfFromSource, isExternalBoletoPage, usePdfDisplayUrl } from '@/lib/pdf-blob';
import { formatDateBr } from '@/lib/format-date';

type Invoice = {
  id: number | string;
  amount?: number | string;
  total?: number | string;
  due_date: string;
  gateway?: string | null;
  gateway_charge_id?: string | null;
  boleto_barcode?: string | null;
  boleto_link?: string | null;
  boleto_pdf?: string | null;
  pix_qrcode?: string | null;
  pix_qrcode_image?: string | null;
};

type Props = {
  clientId: string;
  invoice: Invoice;
  onClose: () => void;
};

const fmtMoney = (v: number | string | undefined) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));

const fmtDate = (d: string) => formatDateBr(d);

export function BoletoPdfModal({ clientId, invoice, onClose }: Props) {
  const [detail, setDetail] = useState<Invoice>(invoice);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [fetchError, setFetchError] = useState('');

  useEffect(() => {
    setDetail(invoice);
    setFetchError('');
  }, [invoice]);

  useEffect(() => {
    const hasLocalPdf = Boolean(detail.boleto_pdf && !isExternalBoletoPage(detail.boleto_pdf));
    if (hasLocalPdf) return;
    if (!detail.boleto_barcode && !detail.gateway_charge_id && !detail.boleto_link) return;

    setLoadingPdf(true);
    setFetchError('');
    getClientBillingInvoice(clientId, detail.id)
      .then((r) => {
        if (r.data) setDetail((prev) => ({ ...prev, ...r.data }));
      })
      .catch((err: unknown) => {
        const apiErr = err as { response?: { data?: { message?: string } } };
        setFetchError(
          apiErr.response?.data?.message ||
            'Nao foi possivel carregar o PDF do boleto. Tente novamente em instantes.',
        );
      })
      .finally(() => setLoadingPdf(false));
  }, [clientId, detail.id, detail.boleto_barcode, detail.boleto_link, detail.boleto_pdf, detail.gateway_charge_id]);

  const pdfSource = boletoPdfSourceFromInvoice(detail) || '';
  const boletoPageUrl = isExternalBoletoPage(detail.boleto_link) ? detail.boleto_link : null;
  const pdfUrl = usePdfDisplayUrl(pdfSource);

  const copyPix = async () => {
    if (!detail.pix_qrcode) return;
    await navigator.clipboard.writeText(detail.pix_qrcode);
    alert('Codigo PIX copiado');
  };

  const copyBarcode = async () => {
    if (!detail.boleto_barcode) return;
    await navigator.clipboard.writeText(detail.boleto_barcode);
    alert('Linha digitavel copiada');
  };

  const handleDownload = () => {
    const ok = downloadPdfFromSource(pdfSource, `boleto-titulo-${detail.id}.pdf`);
    if (!ok) alert('Nao foi possivel baixar o PDF do boleto');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl dark:bg-[#1a1a1a]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-700">
          <div>
            <h3 className="text-lg font-semibold">Boleto — Titulo #{detail.id}</h3>
            <p className="text-sm text-gray-500">
              {fmtMoney(detail.total ?? detail.amount)} · Venc. {fmtDate(detail.due_date)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <X size={18} />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4">
          {detail.boleto_barcode ? (
            <div className="mb-4">
              <label className="mb-1 block text-xs text-gray-500">Linha digitavel</label>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={detail.boleto_barcode}
                  className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-xs dark:border-gray-700 dark:bg-gray-900"
                />
                <button
                  type="button"
                  onClick={copyBarcode}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-xs hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                >
                  <Copy size={14} />
                  Copiar
                </button>
              </div>
            </div>
          ) : (
            <p className="mb-4 text-sm text-gray-500">Linha digitavel nao disponivel.</p>
          )}

          {detail.gateway === 'sicoob' && detail.boleto_barcode?.startsWith('0123456789') && (
            <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300">
              Homologacao Sicoob: linha digitavel e PDF sao dados mock. Desmarque Sandbox em Configuracoes &gt; Gateway &gt; Sicoob para boleto real.
            </p>
          )}

          {loadingPdf ? (
            <p className="text-sm text-gray-500">Carregando PDF do boleto...</p>
          ) : fetchError ? (
            <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
              {fetchError}
            </p>
          ) : boletoPageUrl || pdfUrl ? (
            <>
              <div className="mb-3 flex flex-wrap gap-2">
                {boletoPageUrl && (
                  <a
                    href={boletoPageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C]"
                  >
                    Abrir boleto
                  </a>
                )}
                {pdfUrl && (
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C]"
                  >
                    Abrir PDF
                  </a>
                )}
                {pdfSource && (
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#DC2626] px-4 py-2 text-sm font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950"
                  >
                    <Download size={16} />
                    Baixar PDF
                  </button>
                )}
              </div>
              {boletoPageUrl && !pdfUrl && (
                <p className="mb-3 text-xs text-gray-500">
                  O boleto da Lytex abre em nova aba. O painel do gateway nao permite exibir a pagina dentro do Provix.
                </p>
              )}
              {pdfUrl && (
                <iframe
                  title="Boleto PDF"
                  src={pdfUrl}
                  className="h-[420px] w-full rounded-lg border border-gray-200 dark:border-gray-700"
                />
              )}
            </>
          ) : (
            <p className="text-sm text-gray-500">
              PDF do boleto nao disponivel. Gere o boleto novamente ou aguarde a emissao no gateway.
            </p>
          )}

          {detail.pix_qrcode && (
            <div className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-700">
              <h4 className="mb-3 text-sm font-semibold">Pagar com PIX</h4>
              {detail.pix_qrcode_image ? (
                <div className="mb-3 flex justify-center">
                  <img
                    src={detail.pix_qrcode_image}
                    alt="QR Code PIX"
                    className="h-40 w-40 rounded-lg border border-gray-200 object-contain dark:border-gray-700"
                  />
                </div>
              ) : null}
              <label className="mb-1 block text-xs text-gray-500">Codigo PIX (copia e cola)</label>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={detail.pix_qrcode}
                  className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-xs break-all dark:border-gray-700 dark:bg-gray-900"
                />
                <button
                  type="button"
                  onClick={copyPix}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#F97316] px-3 py-2 text-xs font-medium text-white hover:bg-[#EA580C]"
                >
                  <Copy size={14} />
                  Copiar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
