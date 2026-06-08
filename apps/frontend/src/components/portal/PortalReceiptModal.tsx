'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { createPortalApi } from '@/lib/portal-api';
import { fmtDate, fmtMoney } from '@/lib/portal-utils';
import { usePortal } from './PortalContext';

type Props = {
  invoiceId: number;
  onClose: () => void;
};

export default function PortalReceiptModal({ invoiceId, onClose }: Props) {
  const { slug } = usePortal();
  const [receipt, setReceipt] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const api = createPortalApi(slug);
    api
      .get(`/portal/${slug}/invoices/${invoiceId}/receipt`)
      .then((r) => setReceipt(r.data))
      .catch(() => setReceipt(null))
      .finally(() => setLoading(false));
  }, [slug, invoiceId]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h3 className="text-base font-semibold text-[#111827]">Comprovante de Pagamento</h3>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="animate-spin text-[#DC2626]" size={24} />
          </div>
        ) : receipt ? (
          <div className="mt-4 space-y-2 text-sm">
            <div className="text-2xl font-medium text-[#111]">{fmtMoney(receipt.amount)}</div>
            <div className="text-gray-600">Cliente: {receipt.client_name}</div>
            <div className="text-gray-600">Plano: {receipt.plan_name}</div>
            <div className="text-green-700">
              Pago em {fmtDate(receipt.paid_at)}
              {receipt.payment_method ? ` — ${receipt.payment_method}` : ''}
            </div>
            <div className="text-gray-500 text-xs">
              {receipt.provider_trade_name || receipt.provider_name}
            </div>
          </div>
        ) : (
          <p className="mt-4 text-sm text-gray-500">Comprovante nao disponivel.</p>
        )}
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
