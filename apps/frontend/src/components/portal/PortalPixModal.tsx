'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getPortalInvoicePayment } from '@/lib/portal-api';
import { fmtDate, fmtMoney } from '@/lib/portal-utils';

type Invoice = {
  id: number;
  amount: number | string;
  due_date: string;
  pix_qrcode?: string | null;
  pix_qrcode_image?: string | null;
};

type Props = {
  invoice: Invoice;
  onClose: () => void;
};

export default function PortalPixModal({ invoice, onClose }: Props) {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<Invoice>(invoice);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug || !invoice.id) {
      setDetail(invoice);
      setLoading(false);
      return;
    }
    setDetail(invoice);
    setLoading(true);
    getPortalInvoicePayment(slug, invoice.id)
      .then((data) => {
        if (data) setDetail((prev) => ({ ...prev, ...data }));
      })
      .catch(() => {
        setDetail((prev) => ({ ...prev, pix_qrcode: prev.pix_qrcode || null }));
      })
      .finally(() => setLoading(false));
  }, [slug, invoice]);

  const copyPix = async () => {
    if (!detail.pix_qrcode) return;
    await navigator.clipboard.writeText(detail.pix_qrcode);
    alert('Codigo PIX copiado');
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h3 className="text-base font-semibold text-[#111827]">
          Pagar Fatura — {fmtMoney(detail.amount)}
        </h3>
        <p className="mt-1 text-sm text-gray-500">Vencimento: {fmtDate(detail.due_date)}</p>

        {loading ? (
          <div className="mt-4 flex justify-center py-8">
            <Loader2 className="animate-spin text-[#DC2626]" size={28} />
          </div>
        ) : detail.pix_qrcode_image ? (
          <div className="mt-4 flex justify-center">
            <img
              src={detail.pix_qrcode_image.startsWith('data:')
                ? detail.pix_qrcode_image
                : detail.pix_qrcode_image}
              alt="QR Code PIX"
              className="h-48 w-48 rounded-lg border border-gray-200 object-contain"
            />
          </div>
        ) : detail.pix_qrcode ? (
          <p className="mt-4 rounded-lg bg-gray-50 p-4 text-center text-sm text-gray-500">
            Use o codigo PIX abaixo no app do seu banco.
          </p>
        ) : (
          <div className="mt-4 rounded-lg bg-gray-50 p-4 text-center text-sm text-gray-500">
            Codigo PIX nao disponivel. Entre em contato com o provedor.
          </div>
        )}

        {detail.pix_qrcode && !loading && (
          <div className="mt-4">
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
                className="shrink-0 rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-medium text-white"
              >
                Copiar
              </button>
            </div>
          </div>
        )}

        <p className="mt-4 text-center text-xs text-gray-500">
          Apos o pagamento, aguarde a confirmacao automatica.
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
