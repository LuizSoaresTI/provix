'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getPortalInvoicePayment } from '@/lib/portal-api';
import { fmtDate, fmtMoney } from '@/lib/portal-utils';
import { usePdfDisplayUrl } from '@/lib/pdf-blob';

type Invoice = {
  id: number;
  amount: number | string;
  due_date: string;
  boleto_barcode?: string | null;
  boleto_link?: string | null;
  boleto_pdf?: string | null;
  pix_qrcode?: string | null;
  pix_qrcode_image?: string | null;
};

type Props = {
  invoice: Invoice;
  onClose: () => void;
};

export default function PortalBoletoModal({ invoice, onClose }: Props) {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<Invoice>(invoice);

  useEffect(() => {
    setDetail(invoice);
  }, [invoice]);

  useEffect(() => {
    if (!slug || !invoice.id) return;
    if (detail.boleto_barcode || detail.boleto_pdf || detail.boleto_link) return;
    getPortalInvoicePayment(slug, invoice.id)
      .then((data) => {
        if (data) setDetail((prev) => ({ ...prev, ...data }));
      })
      .catch(() => {});
  }, [slug, invoice.id, detail.boleto_barcode, detail.boleto_pdf, detail.boleto_link]);

  const copyBarcode = async () => {
    if (!detail.boleto_barcode) return;
    await navigator.clipboard.writeText(detail.boleto_barcode);
    alert('Linha digitavel copiada');
  };

  const copyPix = async () => {
    if (!detail.pix_qrcode) return;
    await navigator.clipboard.writeText(detail.pix_qrcode);
    alert('Codigo PIX copiado');
  };

  const pdfUrl = usePdfDisplayUrl(detail.boleto_pdf || detail.boleto_link);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h3 className="text-base font-semibold text-[#111827]">
          Segunda Via — {fmtMoney(detail.amount)}
        </h3>

        {detail.boleto_barcode ? (
          <div className="mt-4">
            <label className="mb-1 block text-xs text-gray-500">Linha digitavel</label>
            <div className="flex gap-2">
              <input
                readOnly
                value={detail.boleto_barcode}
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

        {detail.pix_qrcode && (
          <div className="mt-5 border-t border-gray-100 pt-4">
            <h4 className="text-sm font-medium text-[#111827]">Pagar com PIX</h4>
            {detail.pix_qrcode_image ? (
              <div className="mt-3 flex justify-center">
                <img
                  src={
                    detail.pix_qrcode_image.startsWith('data:')
                      ? detail.pix_qrcode_image
                      : detail.pix_qrcode_image
                  }
                  alt="QR Code PIX"
                  className="h-40 w-40 rounded-lg border border-gray-200 object-contain"
                />
              </div>
            ) : (
              <p className="mt-2 text-xs text-gray-500">
                Use o codigo copia e cola abaixo no app do seu banco.
              </p>
            )}
            <div className="mt-3">
              <label className="mb-1 block text-xs text-gray-500">Codigo PIX (copia e cola)</label>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={detail.pix_qrcode}
                  className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 font-mono text-xs break-all"
                />
                <button
                  type="button"
                  onClick={copyPix}
                  className="shrink-0 rounded-lg bg-[#F97316] px-3 py-2 text-xs font-medium text-white"
                >
                  Copiar
                </button>
              </div>
            </div>
          </div>
        )}

        <p className="mt-4 text-xs text-gray-500">
          Vencimento: {fmtDate(detail.due_date)}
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
