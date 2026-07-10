'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, FileText, Loader2, Receipt } from 'lucide-react';
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge';
import CancelTituloModal from '@/components/clients/CancelTituloModal';
import PaymentPromiseModal from '@/components/clients/PaymentPromiseModal';
import PaymentPromiseBadge from '@/components/clients/PaymentPromiseBadge';
import { BoletoPdfModal } from '@/components/clients/BoletoPdfModal';
import PortalPixModal from '@/components/portal/PortalPixModal';
import { InvoiceReceiptModal } from '@/components/clients/InvoiceReceiptModal';
import { CarneModal } from '@/components/clients/CarneModal';
import { PdfViewerModal } from '@/components/common/PdfViewerModal';
import {
  cancelTitulo,
  deleteInvoice,
  generateClientBoleto,
  generateClientPix,
  generateHybridBoleto,
  getCarnePdf,
  getClientBilling,
  getClientBillingInvoice,
  getConfiguredGateways,
  getHybridBoletoPdf,
  getInternalConfig,
  getInvoiceReceipt,
  getActivePaymentPromises,
  getPaymentPromiseSettings,
  createPaymentPromise,
  cancelPaymentPromise,
  manualPayInvoice,
  updateInvoiceDueDate,
  emitirNfcom,
  getNfcomByInvoice,
} from '@/lib/api';
import { pickGatewayForContract } from '@/lib/gateway-utils';
import { blobFromApiResponse, createPdfObjectUrl, revokePdfObjectUrl } from '@/lib/pdf-blob-response';
import { useToast } from '@/components/ui/Toast';

type Contract = {
  id: string | number;
  plan_name?: string;
  status?: string;
  pppoe_username?: string;
  gateway?: string | null;
};

type Invoice = {
  id: string | number;
  contract_id: string | number;
  reference_month?: string;
  amount: number | string;
  total: number | string;
  due_date: string;
  status: string;
  paid_at?: string;
  paid_by?: string;
  gateway?: string | null;
  payment_method?: string | null;
  gateway_charge_id?: string | null;
  pix_qrcode?: string | null;
  pix_qrcode_image?: string | null;
  boleto_barcode?: string | null;
  boleto_link?: string | null;
  boleto_pdf?: string | null;
  cancelled_at?: string;
  cancelled_by?: string;
  cancellation_reason?: string;
  plan_name?: string;
  contract_status?: string;
  contract_gateway?: string | null;
};

type TituloSection = 'aberto' | 'pagos' | 'cancelados';

type ActivePromise = {
  id: number;
  invoice_id: number;
  contract_id: number;
  promised_date: string;
  status: string;
};

type NfcomInvoiceRow = {
  id?: number;
  status?: string;
  erro_mensagem?: string | null;
  xmotivo?: string;
  autorizada?: boolean;
  nfcom_id?: number;
};

type Props = {
  clientId: string;
  clientName: string;
  contracts: Contract[];
};

const fmt = (v: number | string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v);

const fmtDate = (d?: string) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');

const MESES_REF = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const fmtRefMonth = (ref?: string) => {
  if (!ref) return '—';
  const ym = ref.slice(0, 7);
  const [y, m] = ym.split('-');
  const idx = parseInt(m, 10) - 1;
  return idx >= 0 && idx < 12 ? `${MESES_REF[idx]}/${y}` : ym;
};

const SECTION_TABS: { id: TituloSection; label: string }[] = [
  { id: 'aberto', label: 'Em Aberto' },
  { id: 'pagos', label: 'Pagos' },
  { id: 'cancelados', label: 'Cancelados' },
];

function hasCobrancaGerada(inv: Invoice): boolean {
  return Boolean(inv.gateway_charge_id || inv.pix_qrcode || inv.boleto_barcode || inv.boleto_pdf);
}

function hasBoletoPdf(inv: Invoice): boolean {
  return Boolean(inv.boleto_pdf || inv.boleto_link || inv.boleto_barcode);
}

function isOpenInvoice(status: string): boolean {
  return status === 'pending' || status === 'overdue' || status === 'open';
}

export default function ClientBillingTab({ clientId, clientName, contracts }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [section, setSection] = useState<TituloSection>('aberto');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [contractFilter, setContractFilter] = useState('');
  const [gateway, setGateway] = useState('internal');
  const [efiOk, setEfiOk] = useState(false);
  const [asaasOk, setAsaasOk] = useState(false);
  const [sicoobOk, setSicoobOk] = useState(false);
  const [internalOk, setInternalOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [receiptData, setReceiptData] = useState<any>(null);
  const [pdfViewer, setPdfViewer] = useState<{
    title: string;
    filename: string;
    url: string | null;
    loading: boolean;
    error: string;
  } | null>(null);
  const [carneOpen, setCarneOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [boletoTarget, setBoletoTarget] = useState<Invoice | null>(null);
  const [pixTarget, setPixTarget] = useState<Invoice | null>(null);
  const [promiseTarget, setPromiseTarget] = useState<Invoice | null>(null);
  const [activePromises, setActivePromises] = useState<Record<string, ActivePromise>>({});
  const [promiseMaxDays, setPromiseMaxDays] = useState(5);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | number | null>(null);
  const [nfcomStatus, setNfcomStatus] = useState<Record<number, NfcomInvoiceRow | null>>({});
  const [nfcomBusyId, setNfcomBusyId] = useState<number | null>(null);
  const [copiedPixId, setCopiedPixId] = useState<string | number | null>(null);

  const gatewayFlags = useMemo(
    () => ({ internal: internalOk, efi: efiOk, asaas: asaasOk, sicoob: sicoobOk }),
    [internalOk, efiOk, asaasOk, sicoobOk],
  );

  const loadPromises = useCallback(() => {
    getActivePaymentPromises()
      .then((r) => {
        const map: Record<string, ActivePromise> = {};
        (Array.isArray(r.data) ? r.data : []).forEach((p: ActivePromise) => {
          map[String(p.invoice_id)] = p;
        });
        setActivePromises(map);
      })
      .catch(() => setActivePromises({}));
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    getClientBilling(clientId, contractFilter || undefined)
      .then((r) => setInvoices(r.data || []))
      .catch(() => setInvoices([]))
      .finally(() => setLoading(false));
  }, [clientId, contractFilter]);

  const refreshAll = useCallback(() => {
    load();
    loadPromises();
  }, [load, loadPromises]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const loadNfcomStatus = useCallback((invoiceList: Invoice[]) => {
    const abertas = invoiceList.filter((i) => isOpenInvoice(i.status));
    if (!abertas.length) {
      setNfcomStatus({});
      return;
    }
    Promise.all(
      abertas.map((inv) =>
        getNfcomByInvoice(Number(inv.id))
          .then((r) => ({ invoiceId: Number(inv.id), notas: r.data || [] }))
          .catch(() => ({ invoiceId: Number(inv.id), notas: [] as NfcomInvoiceRow[] })),
      ),
    ).then((results) => {
      const statusMap: Record<number, NfcomInvoiceRow | null> = {};
      results.forEach(({ invoiceId, notas }) => {
        const notasArr = Array.isArray(notas) ? notas : [];
        statusMap[invoiceId] =
          notasArr.find((n) => n.status === 'autorizada') || notasArr[0] || null;
      });
      setNfcomStatus(statusMap);
    });
  }, []);

  useEffect(() => {
    if (!loading) {
      loadNfcomStatus(invoices);
    }
  }, [invoices, loading, loadNfcomStatus]);

  useEffect(() => {
    getPaymentPromiseSettings()
      .then((r) => setPromiseMaxDays(Number(r.data?.promise_max_days) || 5))
      .catch(() => setPromiseMaxDays(5));
  }, []);

  useEffect(() => {
    Promise.all([getConfiguredGateways(), getInternalConfig()])
      .then(([cfg, internal]) => {
        const list: { value: string; label: string }[] = Array.isArray(cfg.data)
          ? cfg.data
          : cfg.data?.gateways || [];
        const hasEfi = list.some((g) => g.value === 'efi');
        const hasAsaas = list.some((g) => g.value === 'asaas');
        const hasSicoob = list.some((g) => g.value === 'sicoob');
        const hasInternal =
          list.some((g) => g.value === 'internal') ||
          Boolean(internal.data?.pix_key || internal.data?.enabled);
        setEfiOk(hasEfi);
        setAsaasOk(hasAsaas);
        setSicoobOk(hasSicoob);
        setInternalOk(hasInternal);
        const gw = pickGatewayForContract(contractFilter || contracts[0]?.id, contracts, {
          internal: hasInternal,
          efi: hasEfi,
          asaas: hasAsaas,
          sicoob: hasSicoob,
        });
        setGateway(gw);
      })
      .catch(() => {});
  }, [contractFilter, contracts]);

  const filteredInvoices = useMemo(() => {
    if (section === 'pagos') return invoices.filter((i) => i.status === 'paid');
    if (section === 'cancelados') return invoices.filter((i) => i.status === 'cancelled');
    return invoices.filter((i) => isOpenInvoice(i.status));
  }, [invoices, section]);

  const sectionCounts = useMemo(
    () => ({
      aberto: invoices.filter((i) => isOpenInvoice(i.status)).length,
      pagos: invoices.filter((i) => i.status === 'paid').length,
      cancelados: invoices.filter((i) => i.status === 'cancelled').length,
    }),
    [invoices],
  );

  const chargeableInvoices = filteredInvoices.filter((i) => isOpenInvoice(i.status));

  const selectedInvoice =
    chargeableInvoices.find((i) => String(i.id) === String(selectedInvoiceId)) ||
    chargeableInvoices[0] ||
    null;

  const selectedContractGateway = selectedInvoice
    ? pickGatewayForContract(
        selectedInvoice.contract_id,
        contracts,
        gatewayFlags,
        selectedInvoice.contract_gateway,
      )
    : pickGatewayForContract(
        contractFilter || contracts[0]?.id,
        contracts,
        gatewayFlags,
        contracts[0]?.gateway,
      );

  const isBankGateway = (gw: string) => ['sicoob', 'efi', 'asaas'].includes(gw);

  const isGatewayConfigured = (gw: string) => {
    if (gw === 'efi') return gatewayFlags.efi;
    if (gw === 'asaas') return gatewayFlags.asaas;
    if (gw === 'sicoob') return gatewayFlags.sicoob;
    if (gw === 'internal') return gatewayFlags.internal;
    return false;
  };

  const canGenerateBankBoleto =
    isBankGateway(selectedContractGateway) &&
    isGatewayConfigured(selectedContractGateway) &&
    selectedInvoice &&
    !hasCobrancaGerada(selectedInvoice);

  useEffect(() => {
    if (!contracts.length) return;
    const gw = pickGatewayForContract(
      selectedInvoice?.contract_id || contractFilter || contracts[0]?.id,
      contracts,
      gatewayFlags,
      selectedInvoice?.contract_gateway || contracts[0]?.gateway,
    );
    setGateway(gw);
  }, [selectedInvoice, contractFilter, contracts, gatewayFlags]);

  const resolveCarneContractId = () => {
    if (contractFilter) return String(contractFilter);
    if (contracts.length === 1) return String(contracts[0].id);
    return '';
  };

  const handleGeneratePix = async (invoice?: Invoice) => {
    const target = invoice || selectedInvoice;
    if (!target) {
      alert('Nenhum titulo em aberto selecionado');
      return;
    }
    const gw = pickGatewayForContract(
      target.contract_id,
      contracts,
      gatewayFlags,
      target.contract_gateway,
    );
    setBusy(true);
    try {
      await generateClientPix(clientId, { invoice_id: target.id, gateway: gw });
      refreshAll();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao gerar PIX');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateBoleto = async (invoice?: Invoice) => {
    const target = invoice || selectedInvoice;
    if (!target) {
      alert('Nenhum titulo em aberto selecionado');
      return;
    }
    const gw = pickGatewayForContract(
      target.contract_id,
      contracts,
      gatewayFlags,
      target.contract_gateway,
    );
    if (gw === 'internal') {
      alert('Este contrato usa Cobranca Interna. Use Boleto PIX (Interno).');
      return;
    }
    setBusy(true);
    try {
      const { data } = await generateClientBoleto(clientId, { invoice_id: target.id, gateway: gw });
      refreshAll();
      let updated = { ...target, gateway: gw, payment_method: 'boleto' as const };
      try {
        const detail = await getClientBillingInvoice(clientId, target.id);
        if (detail.data) updated = { ...updated, ...detail.data };
      } catch {
        updated = {
          ...updated,
          boleto_pdf: data?.pdf ?? target.boleto_pdf,
          boleto_barcode: data?.linha_digitavel || data?.codigo_barras || target.boleto_barcode,
          gateway_charge_id: data?.nosso_numero ?? target.gateway_charge_id,
        };
      }
      setBoletoTarget(updated);
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao gerar boleto');
    } finally {
      setBusy(false);
    }
  };

  const copyPixCode = async (inv: Invoice) => {
    if (!inv.pix_qrcode) return;
    await navigator.clipboard.writeText(inv.pix_qrcode);
    setCopiedPixId(inv.id);
    setTimeout(() => setCopiedPixId(null), 2000);
  };

  const handleGenerateHybridBoleto = async (invoice?: Invoice) => {
    const target = invoice || selectedInvoice;
    if (!target) {
      alert('Nenhum titulo em aberto para gerar boleto');
      return;
    }
    const gw = pickGatewayForContract(
      target.contract_id,
      contracts,
      gatewayFlags,
      target.contract_gateway,
    );
    if (gw !== 'internal') {
      alert('Este contrato usa portador bancario. Use Gerar Boleto do portador.');
      return;
    }
    setBusy(true);
    try {
      await generateHybridBoleto(clientId, target.id);
      if (pdfViewer?.url) revokePdfObjectUrl(pdfViewer.url);
      setPdfViewer({
        title: `Boleto PIX #${target.id}`,
        filename: `boleto-pix-${String(target.id).slice(0, 8)}.pdf`,
        url: null,
        loading: true,
        error: '',
      });
      const blob = await blobFromApiResponse(await getHybridBoletoPdf(clientId, target.id));
      setPdfViewer({
        title: `Boleto PIX #${target.id}`,
        filename: `boleto-pix-${String(target.id).slice(0, 8)}.pdf`,
        url: createPdfObjectUrl(blob),
        loading: false,
        error: '',
      });
      refreshAll();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } }; message?: string };
      const message =
        error.message ||
        error.response?.data?.message ||
        'Erro ao gerar boleto interno';
      setPdfViewer({
        title: `Boleto PIX #${target.id}`,
        filename: `boleto-pix-${String(target.id).slice(0, 8)}.pdf`,
        url: null,
        loading: false,
        error: message,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleManualPay = async (invoice: Invoice) => {
    if (!confirm(`Confirmar baixa manual do titulo #${invoice.id}?`)) return;
    setBusy(true);
    try {
      await manualPayInvoice(clientId, invoice.id);
      refreshAll();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro na baixa manual');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateDueDate = async (invoice: Invoice) => {
    const newDate = prompt('Novo vencimento (AAAA-MM-DD):', invoice.due_date?.slice(0, 10));
    if (!newDate) return;
    setBusy(true);
    try {
      await updateInvoiceDueDate(clientId, invoice.id, newDate);
      refreshAll();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao alterar vencimento');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelTitulo = async (reason: string) => {
    if (!cancelTarget) return;
    const result = await cancelTitulo(clientId, cancelTarget.id, reason);
    if (result.data?.gateway_warning) {
      alert(
        `Titulo cancelado no sistema.\n\nAviso do portador: ${result.data.gateway_warning}`,
      );
    }
    setCancelTarget(null);
    refreshAll();
  };

  const handleCreatePromise = async (promisedDate: string) => {
    if (!promiseTarget) return;
    await createPaymentPromise({
      invoice_id: Number(promiseTarget.id),
      promised_date: promisedDate,
    });
    setPromiseTarget(null);
    refreshAll();
  };

  const handleCancelPromise = async (promiseId: number) => {
    if (!confirm('Cancelar promessa de pagamento deste titulo?')) return;
    setBusy(true);
    try {
      await cancelPaymentPromise(promiseId);
      refreshAll();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao cancelar promessa');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDraft = async (invoice: Invoice) => {
    if (!confirm(`Excluir titulo #${invoice.id} (sem cobranca gerada)?`)) return;
    setBusy(true);
    try {
      await deleteInvoice(clientId, invoice.id);
      refreshAll();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao excluir titulo');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenReceipt = async (invoice: Invoice) => {
    setBusy(true);
    try {
      const { data } = await getInvoiceReceipt(clientId, invoice.id);
      setReceiptData(data);
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao carregar comprovante');
    } finally {
      setBusy(false);
    }
  };

  const handlePrintCarne = async () => {
    const contractId = resolveCarneContractId();
    if (!contractId) {
      alert('Selecione um contrato para imprimir o carne');
      return;
    }
    setBusy(true);
    try {
      if (pdfViewer?.url) revokePdfObjectUrl(pdfViewer.url);
      setPdfViewer({
        title: `Carne — ${clientName}`,
        filename: `carne-contrato-${contractId}.pdf`,
        url: null,
        loading: true,
        error: '',
      });
      const blob = await blobFromApiResponse(await getCarnePdf(contractId));
      setPdfViewer({
        title: `Carne — ${clientName}`,
        filename: `carne-contrato-${contractId}.pdf`,
        url: createPdfObjectUrl(blob),
        loading: false,
        error: '',
      });
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } }; message?: string };
      setPdfViewer({
        title: `Carne — ${clientName}`,
        filename: `carne-contrato-${contractId}.pdf`,
        url: null,
        loading: false,
        error:
          error.message ||
          error.response?.data?.message ||
          'Erro ao gerar PDF do carne',
      });
    } finally {
      setBusy(false);
    }
  };

  const carneContractId = resolveCarneContractId();

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-semibold">Titulos</h3>
          <p className="text-sm text-gray-500">
            Contas a receber do cliente — em aberto, pagos e cancelados
          </p>
        </div>
        <select
          value={contractFilter}
          onChange={(e) => setContractFilter(e.target.value)}
          className="rounded-lg border border-gray-200 bg-transparent px-3 py-2 text-sm dark:border-gray-700"
        >
          <option value="">Todos os contratos</option>
          {contracts.map((c) => (
            <option key={c.id} value={String(c.id)}>
              #{c.id} — {c.plan_name || 'Plano'}
            </option>
          ))}
        </select>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {SECTION_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              section === tab.id
                ? 'bg-[#DC2626] text-white'
                : 'border border-gray-200 text-gray-600 hover:border-[#F97316] hover:text-[#F97316] dark:border-gray-700 dark:text-gray-300'
            }`}
          >
            {tab.label}
            <span className="ml-2 opacity-80">({sectionCounts[tab.id]})</span>
          </button>
        ))}
      </div>

      {section === 'aberto' && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select
            value={gateway}
            onChange={(e) => setGateway(e.target.value)}
            className="rounded-lg border border-gray-200 bg-transparent px-3 py-2 text-sm dark:border-gray-700"
          >
            {internalOk && <option value="internal">Cobranca Interna</option>}
            {efiOk && <option value="efi">Efi (Gerencianet)</option>}
            {asaasOk && <option value="asaas">Asaas</option>}
            {sicoobOk && <option value="sicoob">Sicoob</option>}
          </select>
          <button
            type="button"
            onClick={() => handleGeneratePix()}
            disabled={busy || !selectedInvoice}
            className="rounded-lg bg-[#DC2626] px-3 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            Gerar PIX
          </button>
          {selectedContractGateway === 'internal' && internalOk && (
            <button
              type="button"
              onClick={() => handleGenerateHybridBoleto()}
              disabled={busy || !selectedInvoice}
              className="rounded-lg border border-[#DC2626] px-3 py-2 text-sm font-medium text-[#DC2626] disabled:opacity-50"
            >
              Boleto PIX (Interno)
            </button>
          )}
          {canGenerateBankBoleto && (
            <button
              type="button"
              onClick={() => handleGenerateBoleto()}
              disabled={busy || !selectedInvoice}
              className="rounded-lg border border-[#DC2626] px-3 py-2 text-sm font-medium text-[#DC2626] disabled:opacity-50"
            >
              Gerar Boleto {selectedContractGateway === 'sicoob' ? 'Sicoob' : selectedContractGateway.toUpperCase()}
            </button>
          )}
          {isBankGateway(selectedContractGateway) &&
            !isGatewayConfigured(selectedContractGateway) && (
              <span className="text-xs text-amber-600 dark:text-amber-400">
                Portador {selectedContractGateway.toUpperCase()} nao configurado em Configuracoes → Gateway
              </span>
            )}
          {carneContractId && (
            <>
              <button
                type="button"
                onClick={() => setCarneOpen(true)}
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
              >
                Gerar Carne
              </button>
              <button
                type="button"
                onClick={handlePrintCarne}
                disabled={busy}
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
              >
                Imprimir Carne
              </button>
            </>
          )}
        </div>
      )}

      {section === 'aberto' && selectedInvoice?.pix_qrcode && (
        <div className="mb-4 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">
              Codigo PIX — Titulo #{selectedInvoice.id} · {fmt(selectedInvoice.total || selectedInvoice.amount)} · venc. {fmtDate(selectedInvoice.due_date)}
            </h4>
            <span className="text-xs uppercase text-gray-500">
              {pickGatewayForContract(
                selectedInvoice.contract_id,
                contracts,
                gatewayFlags,
                selectedInvoice.contract_gateway,
              )}
            </span>
          </div>
          {selectedInvoice.pix_qrcode_image ? (
            <div className="mb-3 flex justify-center">
              <img
                src={selectedInvoice.pix_qrcode_image}
                alt="QR Code PIX"
                className="h-40 w-40 rounded-lg border border-gray-200 object-contain dark:border-gray-700"
              />
            </div>
          ) : null}
          <label className="mb-1 block text-xs text-gray-500">Codigo PIX (copia e cola)</label>
          <div className="flex gap-2">
            <input
              readOnly
              value={selectedInvoice.pix_qrcode}
              className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-xs break-all dark:border-gray-700 dark:bg-gray-900"
            />
            <button
              type="button"
              onClick={() => copyPixCode(selectedInvoice)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#F97316] px-3 py-2 text-xs font-medium text-white hover:bg-[#EA580C]"
            >
              <Copy size={14} />
              {copiedPixId === selectedInvoice.id ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-gray-400" size={24} />
        </div>
      ) : filteredInvoices.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white px-6 py-10 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-[#111111]">
          Nenhum titulo nesta secao.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800">
                <th className="p-3 text-left font-medium text-gray-500">Titulo</th>
                <th className="p-3 text-left font-medium text-gray-500">Contrato</th>
                <th className="p-3 text-left font-medium text-gray-500">Vencimento</th>
                <th className="p-3 text-left font-medium text-gray-500">Valor</th>
                <th className="p-3 text-left font-medium text-gray-500">Portador</th>
                <th className="p-3 text-left font-medium text-gray-500">Status</th>
                {section === 'pagos' && (
                  <th className="p-3 text-left font-medium text-gray-500">Pago em</th>
                )}
                {section === 'cancelados' && (
                  <>
                    <th className="p-3 text-left font-medium text-gray-500">Cancelado em</th>
                    <th className="p-3 text-left font-medium text-gray-500">Motivo</th>
                  </>
                )}
                <th className="p-3 text-right font-medium text-gray-500">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {filteredInvoices.map((inv) => (
                <tr
                  key={inv.id}
                  className={`border-b border-gray-100 dark:border-gray-800 ${
                    selectedInvoice && String(selectedInvoice.id) === String(inv.id)
                      ? 'bg-orange-50/50 dark:bg-orange-950/20'
                      : ''
                  }`}
                  onClick={() => {
                    if (section === 'aberto') setSelectedInvoiceId(inv.id);
                  }}
                >
                  <td className="p-3 font-medium">#{inv.id}</td>
                  <td className="p-3 text-gray-600">
                    #{inv.contract_id}
                    {inv.plan_name ? ` · ${inv.plan_name}` : ''}
                  </td>
                  <td className="p-3">{fmtDate(inv.due_date)}</td>
                  <td className="p-3">{fmt(inv.total || inv.amount)}</td>
                  <td className="p-3 uppercase text-gray-500">
                    {pickGatewayForContract(inv.contract_id, contracts, gatewayFlags, inv.contract_gateway)}
                  </td>
                  <td className="p-3">
                    <div className="flex flex-col items-start gap-1">
                      <InvoiceStatusBadge status={inv.status} />
                      {section === 'aberto' && activePromises[String(inv.id)] && (
                        <PaymentPromiseBadge
                          promisedDate={activePromises[String(inv.id)].promised_date}
                          onCancel={() =>
                            handleCancelPromise(activePromises[String(inv.id)].id)
                          }
                          cancelDisabled={busy}
                        />
                      )}
                    </div>
                  </td>
                  {section === 'pagos' && (
                    <td className="p-3 text-gray-600">{fmtDate(inv.paid_at)}</td>
                  )}
                  {section === 'cancelados' && (
                    <>
                      <td className="p-3 text-gray-600">{fmtDate(inv.cancelled_at)}</td>
                      <td className="p-3 max-w-[200px] truncate text-gray-600" title={inv.cancellation_reason}>
                        {inv.cancellation_reason || '—'}
                      </td>
                    </>
                  )}
                  <td className="p-3">
                    <div className="flex justify-end gap-1">
                      {section === 'aberto' && (
                        <>
                          {!inv.pix_qrcode ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleGeneratePix(inv);
                              }}
                              disabled={busy}
                              className="rounded px-2 py-1 text-xs text-[#DC2626] hover:bg-red-50"
                            >
                              PIX
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPixTarget(inv);
                              }}
                              className="rounded px-2 py-1 text-xs text-[#F97316] hover:bg-orange-50"
                            >
                              PIX
                            </button>
                          )}
                          {hasBoletoPdf(inv) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBoletoTarget(inv);
                              }}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[#DC2626] hover:bg-red-50"
                            >
                              <FileText size={12} />
                              Boleto
                            </button>
                          )}
                          {!inv.boleto_barcode && !inv.boleto_pdf && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const gw = pickGatewayForContract(
                                  inv.contract_id,
                                  contracts,
                                  gatewayFlags,
                                  inv.contract_gateway,
                                );
                                if (gw === 'internal') handleGenerateHybridBoleto(inv);
                                else handleGenerateBoleto(inv);
                              }}
                              disabled={busy}
                              className="rounded px-2 py-1 text-xs text-[#DC2626] hover:bg-red-50"
                            >
                              Gerar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleManualPay(inv);
                            }}
                            disabled={busy}
                            className="rounded px-2 py-1 text-xs hover:bg-gray-100 dark:hover:bg-gray-800"
                          >
                            Baixa
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUpdateDueDate(inv);
                            }}
                            disabled={busy}
                            className="rounded px-2 py-1 text-xs hover:bg-gray-100 dark:hover:bg-gray-800"
                          >
                            Venc.
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCancelTarget(inv);
                            }}
                            disabled={busy}
                            className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                          >
                            Cancelar
                          </button>
                          {!hasCobrancaGerada(inv) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteDraft(inv);
                              }}
                              disabled={busy}
                              className="rounded px-2 py-1 text-xs text-gray-500 hover:bg-gray-100"
                            >
                              Excluir
                            </button>
                          )}
                          {isOpenInvoice(inv.status) && !activePromises[String(inv.id)] && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPromiseTarget(inv);
                              }}
                              disabled={busy}
                              className="rounded px-2 py-1 text-xs text-amber-700 hover:bg-amber-50 dark:text-amber-400"
                              title="Promessa de Pagamento"
                            >
                              Promessa
                            </button>
                          )}
                          {(() => {
                            const invId = Number(inv.id);
                            const nfcom = nfcomStatus[invId];
                            const nfcomBusy = nfcomBusyId === invId;
                            const rejeicaoMsg = nfcom?.erro_mensagem || nfcom?.xmotivo || '';

                            if (nfcom?.status === 'autorizada') {
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    router.push(`/financeiro/nfcom?invoice=${invId}`);
                                  }}
                                  className="rounded-md border border-green-200 bg-green-50 px-2 py-0.5 text-xs text-green-700 hover:bg-green-100 dark:border-green-900 dark:bg-green-950/30 dark:text-green-400"
                                  title="NFCom autorizada — clique para ver detalhes"
                                >
                                  NFCom OK
                                </button>
                              );
                            }

                            return (
                              <button
                                type="button"
                                disabled={nfcomBusy}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (
                                    !confirm(
                                      `Emitir NFCom para a fatura de ${fmtRefMonth(inv.reference_month)}?`,
                                    )
                                  ) {
                                    return;
                                  }
                                  setNfcomBusyId(invId);
                                  try {
                                    const { data } = await emitirNfcom(invId);
                                    if (data?.autorizada) {
                                      toast.success(
                                        `NFCom emitida com sucesso para ${clientName} — fatura ${fmtRefMonth(inv.reference_month)}.`,
                                      );
                                      setNfcomStatus((prev) => ({
                                        ...prev,
                                        [invId]: {
                                          status: 'autorizada',
                                          id: data.nfcom_id,
                                          ...data,
                                        },
                                      }));
                                    } else {
                                      toast.error(
                                        `NFCom rejeitada para ${clientName}: ${data?.xmotivo || data?.erro_mensagem || 'Verifique os dados fiscais.'}`,
                                      );
                                      setNfcomStatus((prev) => ({
                                        ...prev,
                                        [invId]: {
                                          status: 'rejeitada',
                                          erro_mensagem: data?.xmotivo || data?.erro_mensagem,
                                          ...data,
                                        },
                                      }));
                                    }
                                  } catch (err: unknown) {
                                    const error = err as {
                                      response?: { data?: { message?: string } };
                                      message?: string;
                                    };
                                    toast.error(
                                      `Erro ao emitir NFCom: ${error.response?.data?.message || error.message}`,
                                    );
                                  } finally {
                                    setNfcomBusyId(null);
                                  }
                                }}
                                className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-700 hover:bg-gray-100 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                                title={
                                  nfcom?.status === 'rejeitada'
                                    ? `Rejeitada: ${rejeicaoMsg}`
                                    : 'Emitir NFCom'
                                }
                              >
                                {nfcomBusy
                                  ? '...'
                                  : nfcom?.status === 'rejeitada'
                                    ? 'NFCom (retry)'
                                    : 'NFCom'}
                              </button>
                            );
                          })()}
                        </>
                      )}
                      {section === 'pagos' && (
                        <button
                          type="button"
                          onClick={() => handleOpenReceipt(inv)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs hover:bg-gray-100 dark:hover:bg-gray-800"
                        >
                          <Receipt size={12} />
                          Comprovante
                        </button>
                      )}
                      {section === 'cancelados' && inv.cancelled_by && (
                        <span className="text-xs text-gray-400">por {inv.cancelled_by}</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PaymentPromiseModal
        open={Boolean(promiseTarget)}
        invoice={promiseTarget}
        promiseMaxDays={promiseMaxDays}
        onClose={() => setPromiseTarget(null)}
        onConfirm={handleCreatePromise}
      />

      <CancelTituloModal
        open={Boolean(cancelTarget)}
        tituloLabel={
          cancelTarget
            ? `Titulo #${cancelTarget.id} — ${fmt(cancelTarget.total || cancelTarget.amount)} — venc. ${fmtDate(cancelTarget.due_date)}`
            : ''
        }
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelTitulo}
      />

      {boletoTarget && (
        <BoletoPdfModal clientId={clientId} invoice={boletoTarget} onClose={() => setBoletoTarget(null)} />
      )}

      {pixTarget && (
        <PortalPixModal
          invoice={{
            id: Number(pixTarget.id),
            amount: pixTarget.total || pixTarget.amount,
            due_date: pixTarget.due_date,
            pix_qrcode: pixTarget.pix_qrcode,
            pix_qrcode_image: pixTarget.pix_qrcode_image,
          }}
          onClose={() => setPixTarget(null)}
        />
      )}

      <PdfViewerModal
        open={Boolean(pdfViewer)}
        title={pdfViewer?.title || 'PDF'}
        pdfUrl={pdfViewer?.url || null}
        loading={pdfViewer?.loading}
        error={pdfViewer?.error}
        filename={pdfViewer?.filename}
        onClose={() => {
          if (pdfViewer?.url) revokePdfObjectUrl(pdfViewer.url);
          setPdfViewer(null);
        }}
      />

      {receiptData && (
        <InvoiceReceiptModal data={receiptData} onClose={() => setReceiptData(null)} />
      )}

      {carneContractId && (
        <CarneModal
          open={carneOpen}
          onClose={() => setCarneOpen(false)}
          contractId={carneContractId}
          clientId={clientId}
          clientName={clientName}
          planName={contracts.find((c) => String(c.id) === carneContractId)?.plan_name}
          mode="manual"
          onSuccess={load}
        />
      )}
    </div>
  );
}
