'use client';

import { useRef } from 'react';
import { useReactToPrint } from 'react-to-print';
import { formatDateBr } from '@/lib/format-date';

export type ReceiptData = {
  invoice_id: string;
  amount: number;
  due_date: string;
  paid_at?: string;
  payment_method?: string;
  paid_by?: string;
  client_name: string;
  client_document?: string;
  plan_name: string;
  contract_id: string;
  provider_name?: string;
  provider_trade_name?: string;
  provider_cnpj?: string;
  provider_phone?: string;
  provider_email?: string;
  provider_city?: string;
  provider_state?: string;
  provider_logo?: string;
  pix_qrcode_image?: string;
};

type Props = {
  data: ReceiptData;
  onClose: () => void;
};

export function InvoiceReceiptModal({ data, onClose }: Props) {
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Comprovante-Fatura-${String(data.invoice_id).slice(0, 8)}`,
  });

  const formatDate = (d: string) => formatDateBr(d);

  const formatDateTime = (d: string) =>
    d ? new Date(d).toLocaleString('pt-BR') : '—';

  const formatMoney = (v: number) =>
    `R$ ${parseFloat(String(v)).toFixed(2).replace('.', ',')}`;

  const paymentMethodLabels: Record<string, string> = {
    pix: 'PIX',
    dinheiro: 'Dinheiro/Loja',
    cartao: 'Cartao',
    boleto: 'Boleto Bancario',
  };
  const paymentMethodLabel =
    paymentMethodLabels[String(data.payment_method || '').toLowerCase()] ||
    (data.payment_method ? String(data.payment_method) : '—');

  const logoUrl = data.provider_logo
    ? String(data.provider_logo).startsWith('http')
      ? String(data.provider_logo)
      : `${window.location.origin}${data.provider_logo}`
    : '';

  const paymentRows = [
    { label: 'Fatura', value: String(data.invoice_id).slice(0, 8) },
    { label: 'Status', value: 'PAGO', highlight: true },
    { label: 'Valor pago', value: formatMoney(data.amount), big: true },
    { label: 'Vencimento', value: formatDate(data.due_date) },
    { label: 'Data do pagamento', value: formatDateTime(data.paid_at || '') },
    { label: 'Forma de pagamento', value: paymentMethodLabel },
    { label: 'Baixa realizada por', value: data.paid_by || 'Sistema' },
  ];

  const clientRows = [
    { label: 'Cliente', value: data.client_name },
    { label: 'CPF/CNPJ', value: data.client_document || '—' },
    { label: 'Plano', value: data.plan_name },
    { label: 'Contrato', value: String(data.contract_id).slice(0, 8) },
  ];

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-[680px] flex-col overflow-y-auto rounded-lg bg-white dark:bg-[#111111]">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-[#111111] px-6 py-4">
          <span className="text-base font-semibold">Comprovante de Pagamento</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handlePrint()}
              className="rounded bg-[#DC2626] px-5 py-2 text-sm font-medium text-white hover:bg-[#B91C1C]"
            >
              Imprimir
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded bg-gray-100 dark:bg-gray-800 px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            >
              Fechar
            </button>
          </div>
        </div>

        <div ref={printRef} className="bg-white p-8 px-10 text-black print:p-0">
          <div className="mb-6 border-b-2 border-[#DC2626] pb-4 text-center">
            {logoUrl && (
              <img src={logoUrl} alt="Logo" className="mx-auto mb-2 h-[60px]" />
            )}
            <div className="text-xl font-bold text-[#DC2626]">
              {data.provider_trade_name || data.provider_name}
            </div>
            <div className="mt-1 text-[11px] text-gray-600">
              CNPJ: {data.provider_cnpj || '—'} | Tel: {data.provider_phone || '—'} |{' '}
              {data.provider_email || ''}
            </div>
          </div>

          <div className="mb-6 text-center text-sm font-bold uppercase tracking-widest">
            Comprovante de Pagamento
          </div>

          {paymentRows.map((row) => (
            <div
              key={row.label}
              className="flex justify-between border-b border-gray-200 py-2 text-xs"
            >
              <span className="text-gray-600">{row.label}</span>
              <span
                className={`font-bold ${
                  row.highlight ? 'text-green-600' : row.big ? 'text-[#DC2626] text-[15px]' : ''
                }`}
              >
                {row.value}
              </span>
            </div>
          ))}

          <div className="mt-5" />

          {clientRows.map((row) => (
            <div
              key={row.label}
              className="flex justify-between border-b border-gray-200 py-2 text-xs"
            >
              <span className="text-gray-600">{row.label}</span>
              <span className="font-bold">{row.value}</span>
            </div>
          ))}

          {data.pix_qrcode_image && (
            <div className="my-6 text-center opacity-35">
              <img
                src={data.pix_qrcode_image}
                alt="QR Code PIX"
                className="mx-auto h-[110px] w-[110px]"
              />
              <div className="mt-1 text-[9px] text-gray-400">
                QR Code utilizado no pagamento
              </div>
            </div>
          )}

          <div className="mt-6 border-t border-gray-300 pt-3 text-center text-[10px] text-gray-600">
            Este documento serve como comprovante de quitacao da divida descrita acima.
            <br />
            {data.provider_city || ''}
            {data.provider_state ? ` — ${data.provider_state}` : ''} | Emitido em:{' '}
            {formatDateTime(new Date().toISOString())}
          </div>

          <div className="mt-10 flex justify-between">
            <div className="w-[45%] border-t border-black pt-2 text-center text-[10px]">
              <div>{data.client_name}</div>
              <div>Cliente</div>
            </div>
            <div className="w-[45%] border-t border-black pt-2 text-center text-[10px]">
              <div>{data.provider_trade_name || data.provider_name}</div>
              <div>Empresa</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
