'use client';

import { Copy, Download, X } from 'lucide-react';
import { downloadPdfFromSource, usePdfDisplayUrl } from '@/lib/pdf-blob';

type Invoice = {
  id: number | string;
  amount?: number | string;
  total?: number | string;
  due_date: string;
  gateway?: string | null;
  boleto_barcode?: string | null;
  boleto_link?: string | null;
  boleto_pdf?: string | null;
};

type Props = {
  invoice: Invoice;
  onClose: () => void;
};

const fmtMoney = (v: number | string | undefined) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));

const fmtDate = (d: string) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');

export function BoletoPdfModal({ invoice, onClose }: Props) {
  const pdfSource = invoice.boleto_pdf || invoice.boleto_link || '';
  const pdfUrl = usePdfDisplayUrl(pdfSource);

  const copyBarcode = async () => {
    if (!invoice.boleto_barcode) return;
    await navigator.clipboard.writeText(invoice.boleto_barcode);
    alert('Linha digitavel copiada');
  };

  const handleDownload = () => {
    const ok = downloadPdfFromSource(pdfSource, `boleto-titulo-${invoice.id}.pdf`);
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
            <h3 className="text-lg font-semibold">Boleto — Titulo #{invoice.id}</h3>
            <p className="text-sm text-gray-500">
              {fmtMoney(invoice.total ?? invoice.amount)} · Venc. {fmtDate(invoice.due_date)}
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
          {invoice.boleto_barcode ? (
            <div className="mb-4">
              <label className="mb-1 block text-xs text-gray-500">Linha digitavel</label>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={invoice.boleto_barcode}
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

          {invoice.gateway === 'sicoob' && invoice.boleto_barcode?.startsWith('0123456789') && (
            <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300">
              Homologacao Sicoob: linha digitavel e pagador sao dados mock da API de testes.
            </p>
          )}

          {pdfUrl ? (
            <>
              <div className="mb-3 flex flex-wrap gap-2">
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C]"
                >
                  Abrir PDF
                </a>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#DC2626] px-4 py-2 text-sm font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950"
                >
                  <Download size={16} />
                  Baixar PDF
                </button>
              </div>
              <iframe
                title="Boleto PDF"
                src={pdfUrl}
                className="h-[420px] w-full rounded-lg border border-gray-200 dark:border-gray-700"
              />
            </>
          ) : (
            <p className="text-sm text-gray-500">
              PDF do boleto nao disponivel. Gere o boleto novamente ou aguarde a emissao no gateway.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
