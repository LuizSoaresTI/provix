'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getPortalInvoicePayment } from '@/lib/portal-api';
import { fmtDate, fmtMoney } from '@/lib/portal-utils';
import { boletoPdfSourceFromInvoice, downloadPdfFromSource, isExternalBoletoPage, usePdfDisplayUrl } from '@/lib/pdf-blob';

type Invoice = {
  id: number;
  amount: number | string;
  due_date: string;
  boleto_barcode?: string | null;
  boleto_link?: string | null;
  boleto_pdf?: string | null;
};

type Props = {
  invoice: Invoice;
  onClose: () => void;
};

export default function PortalBoletoModal({ invoice, onClose }: Props) {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<Invoice>(invoice);
  const [loading, setLoading] = useState(true);

  const pdfSource = boletoPdfSourceFromInvoice(detail) || '';
  const boletoPageUrl = isExternalBoletoPage(detail.boleto_link) ? detail.boleto_link : null;
  const pdfUrl = usePdfDisplayUrl(pdfSource);

  useEffect(() => {
    if (!slug || !invoice.id) {
      setDetail(invoice);
      setLoading(false);
      return;
    }

    setLoading(true);
    setDetail(invoice);
    getPortalInvoicePayment(slug, invoice.id)
      .then((data) => {
        if (data) setDetail((prev) => ({ ...prev, ...data }));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [slug, invoice]);

  const copyBarcode = async () => {
    if (!detail.boleto_barcode) return;
    await navigator.clipboard.writeText(detail.boleto_barcode);
    alert('Linha digitavel copiada');
  };

  const handleDownload = () => {
    const ok = downloadPdfFromSource(pdfSource, `boleto-fatura-${detail.id}.pdf`);
    if (!ok) alert('Nao foi possivel baixar o PDF do boleto');
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-semibold text-[#111827]">
          Segunda Via — {fmtMoney(detail.amount)}
        </h3>
        <p className="mt-1 text-sm text-gray-500">Vencimento: {fmtDate(detail.due_date)}</p>

        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="animate-spin text-[#DC2626]" size={28} />
          </div>
        ) : detail.boleto_barcode ? (
          <div className="mt-4">
            <label className="mb-1 block text-xs text-gray-500">Linha digitavel</label>
            <div className="flex gap-2">
              <input
                readOnly
                value={detail.boleto_barcode}
                className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-xs"
              />
              <button
                type="button"
                onClick={copyBarcode}
                className="shrink-0 rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-medium text-white"
              >
                Copiar
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Linha digitavel nao disponivel para esta fatura.
          </p>
        )}

        {!loading && (boletoPageUrl || pdfUrl) && (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {boletoPageUrl && (
              <a
                href={boletoPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-1 items-center justify-center rounded-lg bg-[#DC2626] py-2.5 text-sm font-medium text-white"
              >
                Abrir boleto
              </a>
            )}
            {pdfUrl && (
              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-1 items-center justify-center rounded-lg bg-[#DC2626] py-2.5 text-sm font-medium text-white"
              >
                Abrir Boleto PDF
              </a>
            )}
            {pdfSource && (
              <button
                type="button"
                onClick={handleDownload}
                className="flex flex-1 items-center justify-center rounded-lg border border-[#DC2626] py-2.5 text-sm font-medium text-[#DC2626]"
              >
                Baixar PDF
              </button>
            )}
          </div>
        )}

        {!loading && !pdfUrl && !boletoPageUrl && detail.boleto_barcode && (
          <p className="mt-3 text-xs text-gray-500">
            PDF do boleto indisponivel. Use a linha digitavel acima para pagar no app do banco.
          </p>
        )}

        <p className="mt-4 text-xs text-gray-500">
          Apos o vencimento: multa 2% + juros 0,033%/dia
        </p>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-lg border border-gray-200 py-2.5 text-sm font-medium text-gray-700"
        >
          Fechar
        </button>
      </div>
    </div>
  );
}
