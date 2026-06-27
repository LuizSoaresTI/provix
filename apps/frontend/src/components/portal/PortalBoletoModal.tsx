'use client';

import { fmtDate, fmtMoney } from '@/lib/portal-utils';
import { usePdfDisplayUrl } from '@/lib/pdf-blob';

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
  const copyBarcode = async () => {
    if (!invoice.boleto_barcode) return;
    await navigator.clipboard.writeText(invoice.boleto_barcode);
    alert('Linha digitavel copiada');
  };

  const pdfUrl = usePdfDisplayUrl(invoice.boleto_pdf || invoice.boleto_link);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h3 className="text-base font-semibold text-[#111827]">
          Segunda Via — {fmtMoney(invoice.amount)}
        </h3>

        {invoice.boleto_barcode ? (
          <div className="mt-4">
            <label className="mb-1 block text-xs text-gray-500">Linha digitavel</label>
            <div className="flex gap-2">
              <input
                readOnly
                value={invoice.boleto_barcode}
                className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-xs"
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
          <p className="mt-4 text-sm text-gray-500">Boleto nao disponivel para esta fatura.</p>
        )}

        {pdfUrl && (
          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex w-full items-center justify-center rounded-lg bg-[#DC2626] py-2.5 text-sm font-medium text-white"
          >
            Abrir Boleto PDF
          </a>
        )}

        <p className="mt-4 text-xs text-gray-500">
          Vencimento: {fmtDate(invoice.due_date)}
          <br />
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
