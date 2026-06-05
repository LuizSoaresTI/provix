'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy, Loader2 } from 'lucide-react';
import api, {
  generateClientBoleto,
  generateClientPix,
  generateHybridBoleto,
  getAsaasConfig,
  getInternalConfig,
  getClientBilling,
  getInvoiceReceipt,
  manualPayInvoice,
  updateInvoiceDueDate,
} from '@/lib/api';
import { getUser } from '@/lib/auth';
import { InvoiceReceiptModal, type ReceiptData } from '@/components/clients/InvoiceReceiptModal';
import { HybridBoletoModal, type HybridBoletoData } from '@/components/clients/HybridBoletoModal';

type Invoice = {
  id: string;
  contract_id: string;
  plan_name: string;
  total: number;
  due_date: string;
  status: string;
  paid_at?: string;
  paid_by?: string;
  gateway?: 'efi' | 'asaas' | 'internal' | string;
  payment_method?: string;
  gateway_charge_id?: string;
  pix_qrcode?: string;
  pix_qrcode_image?: string;
  boleto_barcode?: string;
  boleto_link?: string;
  contract_status?: string;
};

type Props = {
  clientId: string;
  clientName: string;
  contracts: { id: string; plan_name?: string; status?: string }[];
};

const fmt = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

function statusBadge(status: string) {
  const map: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
    paid: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    overdue: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
    cancelled: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
  };
  const labels: Record<string, string> = {
    pending: 'Pendente',
    paid: 'Pago',
    overdue: 'Vencida',
    cancelled: 'Cancelada',
  };
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-medium ${map[status] || map.pending}`}>
      {labels[status] || status}
    </span>
  );
}

export default function ClientBillingTab({ clientId, clientName, contracts }: Props) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [contractFilter, setContractFilter] = useState('');
  const [efiOk, setEfiOk] = useState(false);
  const [asaasOk, setAsaasOk] = useState(false);
  const [internalOk, setInternalOk] = useState(false);
  const [internalConfig, setInternalConfig] = useState<{
    pix_key?: string;
    merchant_name?: string;
  } | null>(null);
  const [gateway, setGateway] = useState<'efi' | 'asaas' | 'internal'>('internal');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  const [pixModal, setPixModal] = useState<Invoice | null>(null);
  const [boletoModal, setBoletoModal] = useState<Invoice | null>(null);
  const [payModal, setPayModal] = useState<Invoice | null>(null);
  const [dueModal, setDueModal] = useState<Invoice | null>(null);
  const [paidAt, setPaidAt] = useState(new Date().toISOString().split('T')[0]);
  const [newDueDate, setNewDueDate] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const [hybridBoletoData, setHybridBoletoData] = useState<HybridBoletoData | null>(null);

  const role = getUser()?.role;
  const canFinancial = role === 'admin' || role === 'financial';

  const load = useCallback(() => {
    setLoading(true);
    getClientBilling(clientId, contractFilter || undefined)
      .then((r) => setInvoices(r.data))
      .catch(() => setInvoices([]))
      .finally(() => setLoading(false));
  }, [clientId, contractFilter]);

  useEffect(() => {
    load();
    Promise.all([
      api.get('/isp/gateways/efi/config').catch(() => ({ data: null })),
      getAsaasConfig().catch(() => ({ data: null })),
      getInternalConfig().catch(() => ({ data: null })),
    ]).then(([efi, asaas, internal]) => {
      const hasEfi = !!efi.data;
      const hasAsaas = !!asaas.data;
      const hasInternal = !!internal.data;
      setEfiOk(hasEfi);
      setAsaasOk(hasAsaas);
      setInternalOk(hasInternal);
      setInternalConfig(internal.data);
      if (hasInternal) setGateway('internal');
      else if (hasEfi) setGateway('efi');
      else if (hasAsaas) setGateway('asaas');
    });
  }, [load]);

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 2000);
  };

  const isChargeable = (inv: Invoice) =>
    inv.status !== 'paid' && inv.status !== 'cancelled';

  const chargeableInvoices = invoices.filter(isChargeable);

  const selectedInvoice =
    chargeableInvoices.find((i) => i.id === selectedInvoiceId) || chargeableInvoices[0] || null;

  const gatewayReady =
    (gateway === 'internal' && internalOk) ||
    (gateway === 'efi' && efiOk) ||
    (gateway === 'asaas' && asaasOk);

  useEffect(() => {
    if (!chargeableInvoices.length) {
      setSelectedInvoiceId('');
      return;
    }
    setSelectedInvoiceId((prev) =>
      chargeableInvoices.some((i) => i.id === prev) ? prev : chargeableInvoices[0].id,
    );
  }, [invoices, contractFilter]);

  const handleGeneratePix = async (invoice?: Invoice) => {
    const target = invoice || selectedInvoice;
    if (!target) {
      alert('Nenhuma fatura em aberto para gerar cobranca');
      return;
    }
    setBusy(true);
    try {
      await generateClientPix(clientId, { invoice_id: target.id, gateway });
      load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao gerar PIX');
    }
    setBusy(false);
  };

  const handleGenerateBoleto = async (invoice?: Invoice) => {
    const target = invoice || selectedInvoice;
    if (!target) {
      alert('Nenhuma fatura em aberto para gerar cobranca');
      return;
    }
    if (gateway === 'internal') {
      alert('Cobranca Interna suporta apenas PIX');
      return;
    }
    setBusy(true);
    try {
      await generateClientBoleto(clientId, { invoice_id: target.id, gateway });
      load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao gerar boleto');
    }
    setBusy(false);
  };

  const handleManualPay = async () => {
    if (!payModal) return;
    setBusy(true);
    try {
      await manualPayInvoice(clientId, payModal.id, paidAt);
      setPayModal(null);
      load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro na baixa');
    }
    setBusy(false);
  };

  const handleUpdateDue = async () => {
    if (!dueModal || !newDueDate) return;
    setBusy(true);
    try {
      await updateInvoiceDueDate(clientId, dueModal.id, newDueDate);
      setDueModal(null);
      load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao atualizar vencimento');
    }
    setBusy(false);
  };

  const hasCharge = (inv: Invoice) =>
    !!(inv.gateway_charge_id || inv.pix_qrcode || inv.boleto_barcode);

  const chargeBadge = (inv: Invoice) => {
    if (inv.status === 'paid') {
      const label = inv.payment_method === 'boleto' ? 'Boleto pago' : 'PIX pago';
      return (
        <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300">
          {label}
        </span>
      );
    }
    if (inv.payment_method === 'boleto' && (inv.boleto_barcode || inv.gateway_charge_id)) {
      return (
        <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300">
          Boleto gerado
        </span>
      );
    }
    if (inv.payment_method === 'pix' && (inv.pix_qrcode || inv.gateway_charge_id)) {
      return (
        <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300">
          PIX gerado
        </span>
      );
    }
    return <span className="text-gray-400">—</span>;
  };

  const handleGenerateHybridBoleto = async (invoice?: Invoice) => {
    const target = invoice || selectedInvoice;
    if (!target) {
      alert('Nenhuma fatura em aberto para gerar boleto');
      return;
    }
    if (!internalOk) {
      alert('Configure a Cobranca Interna em Gateway antes de gerar o boleto PIX');
      return;
    }
    setBusy(true);
    try {
      const { data } = await generateHybridBoleto(clientId, target.id);
      setHybridBoletoData(data);
      load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao gerar boleto PIX');
    }
    setBusy(false);
  };

  const handleViewReceipt = async (invoiceId: string) => {
    setBusy(true);
    try {
      const { data } = await getInvoiceReceipt(clientId, invoiceId);
      setReceiptData(data);
      setShowReceipt(true);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao carregar comprovante');
    }
    setBusy(false);
  };

  const inp =
    'px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm';

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h3 className="font-semibold">Financeiro — {clientName}</h3>
        <div className="flex flex-wrap gap-2 items-center">
          {(efiOk || asaasOk || internalOk) && (
            <select
              value={gateway}
              onChange={(e) => setGateway(e.target.value as 'efi' | 'asaas' | 'internal')}
              className={`${inp} text-sm`}
            >
              {internalOk && <option value="internal">Cobranca Interna</option>}
              {efiOk && <option value="efi">Efi</option>}
              {asaasOk && <option value="asaas">Asaas</option>}
            </select>
          )}
          {chargeableInvoices.length > 0 && (
            <select
              value={selectedInvoice?.id || ''}
              onChange={(e) => setSelectedInvoiceId(e.target.value)}
              className={`${inp} text-sm min-w-[180px]`}
            >
              {chargeableInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {new Date(inv.due_date).toLocaleDateString('pt-BR')} — {fmt(+inv.total)}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => handleGeneratePix()}
            disabled={busy || !selectedInvoice || !gatewayReady}
            className="px-3 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50"
          >
            Gerar PIX
          </button>
          {internalOk && (
            <button
              onClick={() => handleGenerateHybridBoleto()}
              disabled={busy || !selectedInvoice}
              className="px-3 py-2 border border-[#DC2626] text-[#DC2626] rounded-lg text-sm font-medium disabled:opacity-50"
            >
              Gerar Boleto PIX
            </button>
          )}
          {canFinancial && gateway !== 'internal' && (efiOk || asaasOk) && (
            <button
              onClick={() => handleGenerateBoleto()}
              disabled={busy || !selectedInvoice || !gatewayReady}
              className="px-3 py-2 border border-[#DC2626] text-[#DC2626] rounded-lg text-sm font-medium disabled:opacity-50"
            >
              Gerar Boleto
            </button>
          )}
        </div>
        {!loading && chargeableInvoices.length === 0 && (
          <p className="text-xs text-gray-500 mt-2">
            Nenhuma fatura em aberto. Gere faturas no modulo Financeiro para habilitar cobranca.
          </p>
        )}
      </div>

      <div className="mb-4">
        <label className="block text-sm text-gray-500 mb-1">Filtrar por contrato</label>
        <select
          value={contractFilter}
          onChange={(e) => setContractFilter(e.target.value)}
          className={`${inp} max-w-md`}
        >
          <option value="">Todos</option>
          {contracts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.plan_name || c.id.slice(0, 8)} — {c.status}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin text-[#DC2626]" />
        </div>
      ) : (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800">
                <th className="text-left p-3 text-gray-500 font-medium">Vencimento</th>
                <th className="text-left p-3 text-gray-500 font-medium">Plano</th>
                <th className="text-right p-3 text-gray-500 font-medium">Valor</th>
                <th className="text-left p-3 text-gray-500 font-medium">Status</th>
                <th className="text-left p-3 text-gray-500 font-medium">Cobranca</th>
                <th className="text-left p-3 text-gray-500 font-medium">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-gray-500">
                    Nenhuma fatura encontrada
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-gray-100 dark:border-gray-800 last:border-0">
                    <td className="p-3">{new Date(inv.due_date).toLocaleDateString('pt-BR')}</td>
                    <td className="p-3">{inv.plan_name}</td>
                    <td className="p-3 text-right font-medium">{fmt(+inv.total)}</td>
                    <td className="p-3">{statusBadge(inv.status)}</td>
                    <td className="p-3">{chargeBadge(inv)}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        {inv.status === 'paid' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleViewReceipt(inv.id)}
                              disabled={busy}
                              className="px-2 py-1 text-xs bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
                            >
                              Ver Comprovante
                            </button>
                            {inv.payment_method === 'pix' && inv.pix_qrcode && (
                              <button
                                type="button"
                                onClick={() => setPixModal(inv)}
                                className="px-2 py-1 text-xs border border-gray-200 dark:border-gray-700 rounded hover:bg-gray-50 dark:hover:bg-gray-800"
                              >
                                Ver PIX
                              </button>
                            )}
                          </>
                        )}
                        {isChargeable(inv) && !hasCharge(inv) && gatewayReady && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleGeneratePix(inv)}
                              disabled={busy}
                              className="px-2 py-1 text-xs bg-[#DC2626] text-white rounded hover:bg-[#B91C1C] disabled:opacity-50"
                            >
                              Gerar PIX
                            </button>
                            {internalOk && (
                              <button
                                type="button"
                                onClick={() => handleGenerateHybridBoleto(inv)}
                                disabled={busy}
                                className="px-2 py-1 text-xs border border-[#DC2626] text-[#DC2626] rounded hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                              >
                                Boleto PIX
                              </button>
                            )}
                            {canFinancial && gateway !== 'internal' && (efiOk || asaasOk) && (
                              <button
                                type="button"
                                onClick={() => handleGenerateBoleto(inv)}
                                disabled={busy}
                                className="px-2 py-1 text-xs border border-[#DC2626] text-[#DC2626] rounded hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                              >
                                Gerar Boleto
                              </button>
                            )}
                          </>
                        )}
                        {isChargeable(inv) && inv.payment_method === 'pix' && inv.pix_qrcode && (
                          <>
                            <button
                              type="button"
                              onClick={() => setPixModal(inv)}
                              className="px-2 py-1 text-xs border border-gray-200 dark:border-gray-700 rounded hover:bg-gray-50 dark:hover:bg-gray-800"
                            >
                              Ver PIX
                            </button>
                            {internalOk && inv.gateway === 'internal' && (
                              <button
                                type="button"
                                onClick={() => handleGenerateHybridBoleto(inv)}
                                disabled={busy}
                                className="px-2 py-1 text-xs border border-[#DC2626] text-[#DC2626] rounded hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                              >
                                Boleto PIX
                              </button>
                            )}
                          </>
                        )}
                        {isChargeable(inv) && inv.payment_method === 'boleto' && inv.boleto_barcode && (
                          <button
                            type="button"
                            onClick={() => setBoletoModal(inv)}
                            className="px-2 py-1 text-xs border border-gray-200 dark:border-gray-700 rounded hover:bg-gray-50 dark:hover:bg-gray-800"
                          >
                            Ver Boleto
                          </button>
                        )}
                        {canFinancial && isChargeable(inv) && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setPayModal(inv);
                                setPaidAt(new Date().toISOString().split('T')[0]);
                              }}
                              className="px-2 py-1 text-xs border border-green-600 text-green-600 rounded hover:bg-green-50 dark:hover:bg-green-900/20"
                            >
                              Baixa Manual
                            </button>
                            {inv.payment_method === 'boleto' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDueModal(inv);
                                  setNewDueDate(inv.due_date?.split('T')[0] || '');
                                }}
                                className="px-2 py-1 text-xs border border-gray-200 dark:border-gray-700 rounded hover:bg-gray-50 dark:hover:bg-gray-800"
                              >
                                Atualizar Venc.
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {pixModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setPixModal(null)}>
          <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-md w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h4 className="font-semibold">
                PIX — Fatura #{pixModal.id.slice(0, 8)} — {fmt(+pixModal.total)}
              </h4>
              {pixModal.status === 'paid' && (
                <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300">
                  PAGO
                </span>
              )}
            </div>
            {pixModal.pix_qrcode_image && (
              <img
                src={pixModal.pix_qrcode_image}
                alt="QR Code"
                className={`w-48 h-48 mx-auto mb-4 ${pixModal.status === 'paid' ? 'opacity-40 grayscale' : ''}`}
              />
            )}
            {pixModal.status === 'paid' ? (
              <div className="text-sm space-y-2 mb-4">
                <p className="text-gray-500">
                  Este PIX foi utilizado para quitacao desta fatura.
                </p>
                {pixModal.paid_at && (
                  <p>
                    <span className="text-gray-500">Data do pagamento:</span>{' '}
                    {new Date(pixModal.paid_at).toLocaleString('pt-BR')}
                  </p>
                )}
                {pixModal.paid_by && (
                  <p>
                    <span className="text-gray-500">Baixa realizada por:</span> {pixModal.paid_by}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => handleViewReceipt(pixModal.id)}
                  disabled={busy}
                  className="w-full py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50"
                >
                  Ver Comprovante
                </button>
              </div>
            ) : (
              <>
                {pixModal.gateway === 'internal' && internalConfig && (
                  <div className="text-sm space-y-1 mb-4">
                    <p><span className="text-gray-500">Chave PIX:</span> {internalConfig.pix_key}</p>
                    <p><span className="text-gray-500">Favorecido:</span> {internalConfig.merchant_name}</p>
                    <p><span className="text-gray-500">Valor:</span> {fmt(+pixModal.total)}</p>
                  </div>
                )}
                <p className="text-xs text-gray-500 mb-1">Copia e cola</p>
                <div className="flex gap-2">
                  <input readOnly value={pixModal.pix_qrcode || ''} className={`${inp} flex-1 text-xs font-mono`} />
                  <button type="button" onClick={() => copyText(pixModal.pix_qrcode || '', 'pix')} className="p-2 border rounded-lg">
                    {copied === 'pix' ? 'OK' : <Copy size={14} />}
                  </button>
                </div>
                <p className="text-sm text-gray-500 mt-3">
                  Vence em: {new Date(pixModal.due_date).toLocaleDateString('pt-BR')}
                </p>
                {pixModal.gateway === 'internal' && (
                  <p className="text-xs text-amber-700 dark:text-amber-400 mt-3 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
                    ATENCAO: Apos o pagamento, envie o comprovante para nossa equipe pelo WhatsApp ou email.
                    A baixa sera realizada manualmente.
                  </p>
                )}
              </>
            )}
            <button type="button" onClick={() => setPixModal(null)} className="mt-4 w-full py-2 border rounded-lg text-sm">
              Fechar
            </button>
          </div>
        </div>
      )}

      {boletoModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setBoletoModal(null)}>
          <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-md w-full" onClick={(e) => e.stopPropagation()}>
            <h4 className="font-semibold mb-4">
              Boleto — Fatura #{boletoModal.id.slice(0, 8)} — {fmt(+boletoModal.total)}
            </h4>
            <p className="text-xs text-gray-500 mb-1">Linha digitavel</p>
            <div className="flex gap-2 mb-4">
              <input readOnly value={boletoModal.boleto_barcode || ''} className={`${inp} flex-1 text-xs font-mono`} />
              <button type="button" onClick={() => copyText(boletoModal.boleto_barcode || '', 'bar')} className="p-2 border rounded-lg">
                {copied === 'bar' ? 'OK' : <Copy size={14} />}
              </button>
            </div>
            {boletoModal.boleto_link && (
              <a
                href={boletoModal.boleto_link}
                target="_blank"
                rel="noreferrer"
                className="block text-center py-2 bg-[#DC2626] text-white rounded-lg text-sm mb-3"
              >
                Abrir PDF do Boleto
              </a>
            )}
            <p className="text-sm text-gray-500">
              Vence em: {new Date(boletoModal.due_date).toLocaleDateString('pt-BR')}
            </p>
            <button type="button" onClick={() => setBoletoModal(null)} className="mt-4 w-full py-2 border rounded-lg text-sm">
              Fechar
            </button>
          </div>
        </div>
      )}

      {payModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setPayModal(null)}>
          <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
            <h4 className="font-semibold mb-4">Baixa Manual — Fatura #{payModal.id.slice(0, 8)}</h4>
            <p className="text-sm mb-2">Valor: {fmt(+payModal.total)}</p>
            <label className="block text-sm font-medium mb-1">Data do pagamento</label>
            <input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className={`${inp} w-full mb-4`} />
            <div className="flex gap-2">
              <button type="button" onClick={() => setPayModal(null)} className="flex-1 py-2 border rounded-lg text-sm">
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleManualPay}
                disabled={busy}
                className="flex-1 py-2 bg-green-600 text-white rounded-lg text-sm disabled:opacity-50"
              >
                Confirmar Baixa
              </button>
            </div>
          </div>
        </div>
      )}

      {showReceipt && receiptData && (
        <InvoiceReceiptModal
          data={receiptData}
          onClose={() => {
            setShowReceipt(false);
            setReceiptData(null);
          }}
        />
      )}

      {hybridBoletoData && (
        <HybridBoletoModal
          data={hybridBoletoData}
          onClose={() => setHybridBoletoData(null)}
        />
      )}

      {dueModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDueModal(null)}>
          <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
            <h4 className="font-semibold mb-4">Atualizar Vencimento</h4>
            <label className="block text-sm font-medium mb-1">Nova data</label>
            <input type="date" value={newDueDate} onChange={(e) => setNewDueDate(e.target.value)} className={`${inp} w-full mb-4`} />
            <div className="flex gap-2">
              <button type="button" onClick={() => setDueModal(null)} className="flex-1 py-2 border rounded-lg text-sm">
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleUpdateDue}
                disabled={busy}
                className="flex-1 py-2 bg-[#DC2626] text-white rounded-lg text-sm disabled:opacity-50"
              >
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
