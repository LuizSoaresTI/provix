'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, Loader2, Receipt } from 'lucide-react';
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge';
import CancelTituloModal from '@/components/clients/CancelTituloModal';
import ManualPayModal, {
  type ManualPayMethod,
  type ManualPaySplit,
} from '@/components/clients/ManualPayModal';
import PaymentPromiseModal from '@/components/clients/PaymentPromiseModal';
import PaymentPromiseBadge from '@/components/clients/PaymentPromiseBadge';
import { BoletoPdfModal } from '@/components/clients/BoletoPdfModal';
import PortalPixModal from '@/components/portal/PortalPixModal';
import { InvoiceReceiptModal } from '@/components/clients/InvoiceReceiptModal';
import { CarneModal } from '@/components/clients/CarneModal';
import { PdfViewerModal } from '@/components/common/PdfViewerModal';
import {
  cancelTitulo,
  uncancelTitulo,
  deleteInvoice,
  generateClientBoleto,
  generateClientPix,
  generateHybridBoleto,
  getCarnePdf,
  printClientInvoicesPdf,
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
import { parseConfiguredGateways, pickGatewayForContract } from '@/lib/gateway-utils';
import { blobFromApiResponse, apiErrorMessage, createPdfObjectUrl, revokePdfObjectUrl } from '@/lib/pdf-blob-response';
import { useToast } from '@/components/ui/Toast';
import { createAgreement, generateInvoice } from '@/lib/invoices-api';
import { ClientAgreementModal } from '@/components/clients/ClientAgreementModal';
import { extractApiError, MESSAGING_CHANNEL_LABELS, sendInvoicePdf } from '@/lib/messaging';
import { formatDateBr } from '@/lib/format-date';

type Contract = {
  id: string | number;
  plan_name?: string;
  status?: string;
  pppoe_username?: string;
  gateway?: string | null;
  payment_type?: string | null;
  payment_method?: string | null;
  unified_billing_parent_id?: number | string | null;
};

type Invoice = {
  id: string | number;
  contract_id: string | number;
  reference_month?: string;
  amount: number | string;
  fine?: number | string;
  interest?: number | string;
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

const fmtDate = (d?: string) => formatDateBr(d);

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

function todayBr() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

function isLateInvoice(inv: Invoice): boolean {
  if (!isOpenInvoice(inv.status)) return false;
  if (inv.status === 'overdue') return true;
  const due = (inv.due_date || '').slice(0, 10);
  return Boolean(due) && due < todayBr();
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
  const [lytexOk, setLytexOk] = useState(false);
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
  const [cancelTargets, setCancelTargets] = useState<Invoice[]>([]);
  const [manualPayTarget, setManualPayTarget] = useState<Invoice | null>(null);
  const [boletoTarget, setBoletoTarget] = useState<Invoice | null>(null);
  const [pixTarget, setPixTarget] = useState<Invoice | null>(null);
  const [promiseTarget, setPromiseTarget] = useState<Invoice | null>(null);
  const [activePromises, setActivePromises] = useState<Record<string, ActivePromise>>({});
  const [promiseMaxDays, setPromiseMaxDays] = useState(5);
  const [blockDaysAfterDue, setBlockDaysAfterDue] = useState(1);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | number | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [nfcomStatus, setNfcomStatus] = useState<Record<number, NfcomInvoiceRow | null>>({});
  const [nfcomBusyId, setNfcomBusyId] = useState<number | null>(null);
  const [avulsoOpen, setAvulsoOpen] = useState(false);
  const [avulsoSaving, setAvulsoSaving] = useState(false);
  const [acordoOpen, setAcordoOpen] = useState(false);
  const [acordoSaving, setAcordoSaving] = useState(false);
  const [avulsoForm, setAvulsoForm] = useState({
    contractId: '',
    amount: '',
    dueDate: '',
    notes: '',
  });

  const billableContracts = useMemo(
    () => contracts.filter((c) => c.status !== 'cancelled'),
    [contracts],
  );

  const gatewayFlags = useMemo(
    () => ({ internal: internalOk, efi: efiOk, asaas: asaasOk, sicoob: sicoobOk, lytex: lytexOk }),
    [internalOk, efiOk, asaasOk, sicoobOk, lytexOk],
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
      .then((r) => {
        setPromiseMaxDays(Number(r.data?.promise_max_days) || 5);
        const tolerance = Number(r.data?.block_days_after_due);
        setBlockDaysAfterDue(Number.isFinite(tolerance) && tolerance >= 0 ? tolerance : 1);
      })
      .catch(() => {
        setPromiseMaxDays(5);
        setBlockDaysAfterDue(1);
      });
  }, []);

  useEffect(() => {
    Promise.all([getConfiguredGateways(), getInternalConfig()])
      .then(([cfg, internal]) => {
        const list = parseConfiguredGateways(cfg.data);
        const hasEfi = list.some((g) => g.value === 'efi');
        const hasAsaas = list.some((g) => g.value === 'asaas');
        const hasSicoob = list.some((g) => g.value === 'sicoob');
        const hasLytex = list.some((g) => g.value === 'lytex');
        const hasInternal =
          list.some((g) => g.value === 'internal') ||
          Boolean(internal.data?.pix_key || internal.data?.enabled);
        setEfiOk(hasEfi);
        setAsaasOk(hasAsaas);
        setSicoobOk(hasSicoob);
        setLytexOk(hasLytex);
        setInternalOk(hasInternal);
        const gw = pickGatewayForContract(contractFilter || contracts[0]?.id, contracts, {
          internal: hasInternal,
          efi: hasEfi,
          asaas: hasAsaas,
          sicoob: hasSicoob,
          lytex: hasLytex,
        });
        setGateway(gw);
      })
      .catch(() => {});
  }, [contractFilter, contracts]);

  const filteredInvoices = useMemo(() => {
    const byDueAsc = (a: Invoice, b: Invoice) => {
      const da = String(a.due_date || '').slice(0, 10);
      const db = String(b.due_date || '').slice(0, 10);
      if (da !== db) return da.localeCompare(db);
      return Number(a.id) - Number(b.id);
    };
    if (section === 'pagos') return invoices.filter((i) => i.status === 'paid').sort(byDueAsc);
    if (section === 'cancelados') return invoices.filter((i) => i.status === 'cancelled').sort(byDueAsc);
    return invoices.filter((i) => isOpenInvoice(i.status)).sort(byDueAsc);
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

  const selectableInvoices = useMemo(
    () => (section === 'aberto' ? filteredInvoices.filter((i) => isOpenInvoice(i.status)) : []),
    [filteredInvoices, section],
  );

  const checkedInvoices = useMemo(
    () => selectableInvoices.filter((i) => checkedIds.has(String(i.id))),
    [selectableInvoices, checkedIds],
  );

  const allSelectableChecked =
    selectableInvoices.length > 0 &&
    selectableInvoices.every((i) => checkedIds.has(String(i.id)));

  const someSelectableChecked = checkedInvoices.length > 0 && !allSelectableChecked;

  useEffect(() => {
    setCheckedIds(new Set());
  }, [section, contractFilter]);

  const toggleCheck = (id: string | number) => {
    const key = String(id);
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleCheckAll = () => {
    if (allSelectableChecked) {
      setCheckedIds(new Set());
      return;
    }
    setCheckedIds(new Set(selectableInvoices.map((i) => String(i.id))));
  };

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

  const isBankGateway = (gw: string) => ['sicoob', 'efi', 'asaas', 'lytex'].includes(gw);

  const isGatewayConfigured = (gw: string) => {
    if (gw === 'efi') return gatewayFlags.efi;
    if (gw === 'asaas') return gatewayFlags.asaas;
    if (gw === 'sicoob') return gatewayFlags.sicoob;
    if (gw === 'lytex') return gatewayFlags.lytex;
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

  const isCarneContract = (c: Contract) => {
    const type = String(c.payment_type || c.payment_method || '').toLowerCase();
    return type === 'carne';
  };

  const resolveCarneContractId = () => {
    const openContracts = contracts.filter((c) => c.status !== 'cancelled');
    const unifiedParent = openContracts.find((c) =>
      openContracts.some((other) => Number(other.unified_billing_parent_id) === Number(c.id)),
    );
    if (unifiedParent) return String(unifiedParent.id);
    // Filtro de contrato selecionado na aba Titulos
    if (contractFilter) return String(contractFilter);
    // Titulo selecionado define o contrato
    if (selectedInvoice?.contract_id) return String(selectedInvoice.contract_id);
    // Cliente com um unico contrato tipo carne
    const carneContracts = contracts.filter(isCarneContract);
    if (carneContracts.length === 1) return String(carneContracts[0].id);
    // Cliente com um unico contrato (qualquer tipo)
    if (contracts.length === 1) return String(contracts[0].id);
    // Varios contratos: prioriza o primeiro ativo do tipo carne
    const activeCarne = carneContracts.find((c) => c.status === 'active') || carneContracts[0];
    if (activeCarne) return String(activeCarne.id);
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

  const handleSendInvoicePdf = async (invoice: Invoice, force = false) => {
    if (
      !force &&
      !confirm(
        `Gerar e enviar o PDF da fatura ${fmtRefMonth(invoice.reference_month)} via SMS/WhatsApp (conta padrao)?`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const { data } = await sendInvoicePdf(Number(invoice.id), force);
      if (data.alreadySent) {
        const sentAt = new Date(data.alreadySentAt).getTime();
        const mins = Number.isFinite(sentAt)
          ? Math.max(1, Math.round((Date.now() - sentAt) / 60000))
          : 5;
        const retry = confirm(
          `PDF desta fatura ja foi enviado ha ${mins} min. Enviar de novo?`,
        );
        setBusy(false);
        if (retry) {
          await handleSendInvoicePdf(invoice, true);
        }
        return;
      }
      const channelLabel =
        MESSAGING_CHANNEL_LABELS[data.channel as keyof typeof MESSAGING_CHANNEL_LABELS] ||
        data.channel;
      if (data.success) {
        toast.success(
          `PDF enviado via ${channelLabel}${data.apelido ? ` (${data.apelido})` : ''}.`,
        );
      } else {
        toast.error(
          `Falha no envio via ${channelLabel}: ${data.providerResponse || 'erro desconhecido'}`,
        );
      }
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Erro ao enviar PDF da fatura'));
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
        title: `Boleto PIX ${target.id}`,
        filename: `boleto-pix-${String(target.id).slice(0, 8)}.pdf`,
        url: null,
        loading: true,
        error: '',
      });
      const blob = await blobFromApiResponse(await getHybridBoletoPdf(clientId, target.id));
      setPdfViewer({
        title: `Boleto PIX ${target.id}`,
        filename: `boleto-pix-${String(target.id).slice(0, 8)}.pdf`,
        url: createPdfObjectUrl(blob),
        loading: false,
        error: '',
      });
      refreshAll();
    } catch (err: unknown) {
      setPdfViewer({
        title: `Boleto PIX ${target.id}`,
        filename: `boleto-pix-${String(target.id).slice(0, 8)}.pdf`,
        url: null,
        loading: false,
        error: await apiErrorMessage(err, 'Erro ao gerar boleto interno'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleManualPay = (invoice: Invoice) => {
    setManualPayTarget(invoice);
  };

  const confirmManualPay = async (
    paymentMethod: ManualPayMethod,
    removeInterest: boolean,
    split?: ManualPaySplit,
  ) => {
    if (!manualPayTarget) return;
    setBusy(true);
    try {
      await manualPayInvoice(clientId, manualPayTarget.id, {
        payment_method: paymentMethod,
        remove_interest: removeInterest,
        ...(split
          ? {
              split_cash_amount: split.cashAmount,
              split_other_method: split.otherMethod,
              split_other_amount: split.otherAmount,
            }
          : {}),
      });
      refreshAll();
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
    if (!cancelTargets.length) return;
    const warnings: string[] = [];
    let ok = 0;
    let fail = 0;
    for (const inv of cancelTargets) {
      try {
        const result = await cancelTitulo(clientId, inv.id, reason);
        ok += 1;
        if (result.data?.gateway_warning) {
          warnings.push(`#${inv.id}: ${result.data.gateway_warning}`);
        }
      } catch (err: unknown) {
        fail += 1;
        warnings.push(`#${inv.id}: ${await apiErrorMessage(err, 'erro ao cancelar')}`);
      }
    }
    setCancelTargets([]);
    setCheckedIds(new Set());
    refreshAll();
    if (warnings.length || fail) {
      alert(
        `Cancelados: ${ok}. Falhas: ${fail}.${
          warnings.length ? `\n\nAvisos:\n${warnings.join('\n')}` : ''
        }`,
      );
    } else if (ok > 0) {
      toast.success(
        ok === 1
          ? 'Cancelamento Realizado com Sucesso'
          : `${ok} titulos cancelados com sucesso`,
      );
    }
  };

  const handleBulkUpdateDueDate = async () => {
    if (!checkedInvoices.length) {
      alert('Selecione ao menos um titulo');
      return;
    }
    const sample = checkedInvoices[0].due_date?.slice(0, 10) || '';
    const newDate = prompt(
      `Novo vencimento para ${checkedInvoices.length} titulo(s) (AAAA-MM-DD):`,
      sample,
    );
    if (!newDate) return;
    setBusy(true);
    let ok = 0;
    let fail = 0;
    try {
      for (const inv of checkedInvoices) {
        try {
          await updateInvoiceDueDate(clientId, inv.id, newDate);
          ok += 1;
        } catch {
          fail += 1;
        }
      }
      setCheckedIds(new Set());
      refreshAll();
      if (fail) alert(`Vencimento atualizado em ${ok}. Falhas: ${fail}.`);
      else toast.success(`Vencimento atualizado em ${ok} titulo(s)`);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkGenerateBoletos = async () => {
    if (!checkedInvoices.length) {
      alert('Selecione ao menos um titulo');
      return;
    }
    setBusy(true);
    let ok = 0;
    let fail = 0;
    const errors: string[] = [];
    try {
      for (const inv of checkedInvoices) {
        const gw = pickGatewayForContract(
          inv.contract_id,
          contracts,
          gatewayFlags,
          inv.contract_gateway,
        );
        try {
          if (gw === 'internal') {
            await generateHybridBoleto(clientId, inv.id);
          } else {
            await generateClientBoleto(clientId, { invoice_id: inv.id, gateway: gw });
          }
          ok += 1;
        } catch (err: unknown) {
          fail += 1;
          errors.push(`#${inv.id}: ${await apiErrorMessage(err, 'erro')}`);
        }
      }
      setCheckedIds(new Set());
      refreshAll();
      if (fail) {
        alert(`Boletos gerados/atualizados: ${ok}. Falhas: ${fail}.\n\n${errors.slice(0, 8).join('\n')}`);
      } else {
        toast.success(`${ok} boleto(s) gerado(s)/atualizado(s)`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBulkPrintBoletos = async () => {
    if (!checkedInvoices.length) {
      alert('Selecione ao menos um titulo');
      return;
    }
    setBusy(true);
    try {
      if (pdfViewer?.url) revokePdfObjectUrl(pdfViewer.url);
      setPdfViewer({
        title: `Cobranca — ${clientName}`,
        filename: `Cobranca_${clientName.replace(/\s+/g, '_')}.pdf`,
        url: null,
        loading: true,
        error: '',
      });
      const blob = await blobFromApiResponse(
        await printClientInvoicesPdf(
          clientId,
          checkedInvoices.map((inv) => inv.id),
        ),
      );
      setPdfViewer({
        title: `Cobranca — ${clientName}`,
        filename: `Cobranca_${clientName.replace(/\s+/g, '_')}.pdf`,
        url: createPdfObjectUrl(blob),
        loading: false,
        error: '',
      });
    } catch (err: unknown) {
      setPdfViewer({
        title: `Cobranca — ${clientName}`,
        filename: `Cobranca_${clientName.replace(/\s+/g, '_')}.pdf`,
        url: null,
        loading: false,
        error: await apiErrorMessage(err, 'Erro ao gerar PDF dos titulos'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelLytexCharge = async (inv: Invoice) => {
    if (
      !confirm(
        `Cancelar o boleto Lytex do titulo #${inv.id}? O titulo ja esta cancelado no Provix.`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await cancelTitulo(clientId, inv.id, 'Cancelamento da cobranca na Lytex');
      toast.success(`Boleto Lytex do titulo #${inv.id} cancelado`);
      refreshAll();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao cancelar boleto na Lytex');
    } finally {
      setBusy(false);
    }
  };

  const handleUncancelTitulo = async (inv: Invoice) => {
    if (
      !confirm(
        `Desfazer cancelamento do titulo ${inv.id}?\n\nO titulo voltara como pendente ou vencido. Se a cobranca no portador foi cancelada, sera necessario gerar o boleto novamente.`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const result = await uncancelTitulo(clientId, inv.id);
      if (result.data?.gateway_note) {
        alert(`${result.data.message}\n\n${result.data.gateway_note}`);
      }
      refreshAll();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao desfazer cancelamento');
    } finally {
      setBusy(false);
    }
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
    if (!confirm(`Excluir titulo ${invoice.id} (sem cobranca gerada)?`)) return;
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

  const handlePrintCarne = async (part: 'cover' | 'carne' = 'carne') => {
    const contractId = resolveCarneContractId();
    if (!contractId) {
      alert('Selecione um contrato para imprimir o carne');
      return;
    }
    const isCover = part === 'cover';
    const title = isCover ? `Capa do carne — ${clientName}` : `Carne — ${clientName}`;
    const filename = isCover
      ? `capa-carne-contrato-${contractId}.pdf`
      : `carne-contrato-${contractId}.pdf`;
    setBusy(true);
    try {
      if (pdfViewer?.url) revokePdfObjectUrl(pdfViewer.url);
      setPdfViewer({
        title,
        filename,
        url: null,
        loading: true,
        error: '',
      });
      const blob = await blobFromApiResponse(await getCarnePdf(contractId, part));
      setPdfViewer({
        title,
        filename,
        url: createPdfObjectUrl(blob),
        loading: false,
        error: '',
      });
    } catch (err: unknown) {
      setPdfViewer({
        title,
        filename,
        url: null,
        loading: false,
        error: await apiErrorMessage(err, 'Erro ao gerar PDF do carne'),
      });
    } finally {
      setBusy(false);
    }
  };

  const carneContractId = resolveCarneContractId();

  const openAvulsoModal = () => {
    const defaultContract =
      contractFilter ||
      (billableContracts[0] ? String(billableContracts[0].id) : '');
    setAvulsoForm({
      contractId: defaultContract,
      amount: '',
      dueDate: '',
      notes: '',
    });
    setAvulsoOpen(true);
  };

  const handleGenerateAvulso = async () => {
    const amountValue = Number(avulsoForm.amount);
    if (!avulsoForm.contractId) {
      alert('Selecione o contrato.');
      return;
    }
    if (!avulsoForm.amount || Number.isNaN(amountValue) || amountValue <= 0) {
      alert('Informe o valor (R$) do boleto avulso.');
      return;
    }
    if (!avulsoForm.dueDate) {
      alert('Informe o vencimento.');
      return;
    }

    const referenceMonth = avulsoForm.dueDate.slice(0, 7);

    setAvulsoSaving(true);
    try {
      const res = await generateInvoice({
        contractId: Number(avulsoForm.contractId),
        referenceMonth,
        amount: amountValue,
        dueDate: avulsoForm.dueDate,
        notes: avulsoForm.notes || undefined,
        discount: 0,
      });
      const invoiceId = res.data?.id;
      setAvulsoOpen(false);
      toast.success('Boleto avulso gerado com sucesso');
      refreshAll();
      if (invoiceId) {
        router.push(`/financeiro/${invoiceId}`);
      }
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao gerar boleto avulso');
    } finally {
      setAvulsoSaving(false);
    }
  };

  const lateInvoices = invoices.filter(isLateInvoice);

  const handleGenerateAcordo = async (payload: {
    contractId: number;
    invoiceIds: number[];
    amount: number;
    dueDate: string;
    notes?: string;
  }) => {
    setAcordoSaving(true);
    try {
      const res = await createAgreement(payload);
      const invoiceId = res.data?.id;
      setAcordoOpen(false);
      toast.success('Acordo gerado. Os titulos atrasados foram cancelados.');
      refreshAll();
      if (invoiceId) {
        router.push(`/financeiro/${invoiceId}`);
      }
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao gerar acordo');
    } finally {
      setAcordoSaving(false);
    }
  };

  return (
    <div className="space-y-4">
    <div className="provix-card">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="provix-card-title">Titulos</h3>
          <p className="text-sm provix-label">
            Contas a receber do cliente — em aberto, pagos e cancelados
          </p>
        </div>
        <select
          value={contractFilter}
          onChange={(e) => setContractFilter(e.target.value)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-[#1a1a1a] dark:text-gray-100"
        >
          <option value="">Todos os contratos</option>
          {contracts.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.id} — {c.plan_name || 'Plano'}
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
        <button
          type="button"
          onClick={() => setAcordoOpen(true)}
          className="rounded-lg border border-[#DC2626] px-4 py-2 text-sm font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30"
        >
          Acordos
        </button>
      </div>

      {section === 'aberto' && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select
            value={gateway}
            onChange={(e) => setGateway(e.target.value)}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-[#1a1a1a] dark:text-gray-100"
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
          <button
            type="button"
            onClick={openAvulsoModal}
            disabled={busy || billableContracts.length === 0}
            className="rounded-lg border border-[#DC2626] px-3 py-2 text-sm font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
          >
            Boleto Avulso
          </button>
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
                onClick={() => handlePrintCarne('cover')}
                disabled={busy}
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
              >
                Imprimir Capa
              </button>
              <button
                type="button"
                onClick={() => handlePrintCarne('carne')}
                disabled={busy}
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
              >
                Imprimir Carne
              </button>
            </>
          )}
        </div>
      )}

      {section === 'aberto' && checkedInvoices.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#F97316]/40 bg-orange-50/60 px-3 py-2 dark:border-orange-800/50 dark:bg-orange-950/30">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
            {checkedInvoices.length} selecionado(s)
          </span>
          {carneContractId && (
            <button
              type="button"
              onClick={() => handlePrintCarne('cover')}
              disabled={busy}
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm dark:border-gray-700 dark:bg-[#111111] disabled:opacity-50"
            >
              Imprimir Capa
            </button>
          )}
          <button
            type="button"
            onClick={handleBulkPrintBoletos}
            disabled={busy}
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm dark:border-gray-700 dark:bg-[#111111] disabled:opacity-50"
          >
            Imprimir
          </button>
          <button
            type="button"
            onClick={handleBulkGenerateBoletos}
            disabled={busy}
            className="rounded-lg border border-[#DC2626] px-3 py-1.5 text-sm font-medium text-[#DC2626] disabled:opacity-50"
          >
            Gerar / Atualizar boleto
          </button>
          <button
            type="button"
            onClick={handleBulkUpdateDueDate}
            disabled={busy}
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm dark:border-gray-700 dark:bg-[#111111] disabled:opacity-50"
          >
            Alterar venc.
          </button>
          <button
            type="button"
            onClick={() => setCancelTargets(checkedInvoices)}
            disabled={busy}
            className="rounded-lg bg-[#DC2626] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => setCheckedIds(new Set())}
            disabled={busy}
            className="rounded-lg px-2 py-1.5 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
          >
            Limpar
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-gray-400" size={24} />
        </div>
      ) : filteredInvoices.length === 0 ? (
        <div className="px-6 py-10 text-center text-sm provix-label">
          Nenhum titulo nesta secao.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800">
                {section === 'aberto' && (
                  <th className="w-10 p-3 text-left">
                    <input
                      type="checkbox"
                      checked={allSelectableChecked}
                      ref={(el) => {
                        if (el) el.indeterminate = someSelectableChecked;
                      }}
                      onChange={toggleCheckAll}
                      className="h-4 w-4 rounded border-gray-300 text-[#DC2626] focus:ring-[#DC2626]"
                      title="Selecionar todos"
                      aria-label="Selecionar todos"
                    />
                  </th>
                )}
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
                  } ${
                    checkedIds.has(String(inv.id))
                      ? 'bg-red-50/40 dark:bg-red-950/20'
                      : ''
                  }`}
                  onClick={() => {
                    if (section === 'aberto') setSelectedInvoiceId(inv.id);
                  }}
                >
                  {section === 'aberto' && (
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checkedIds.has(String(inv.id))}
                        onChange={() => toggleCheck(inv.id)}
                        className="h-4 w-4 rounded border-gray-300 text-[#DC2626] focus:ring-[#DC2626]"
                        aria-label={`Selecionar titulo ${inv.id}`}
                      />
                    </td>
                  )}
                  <td className="p-3 font-medium">{inv.id}</td>
                  <td className="p-3 text-gray-600">
                    {inv.contract_id}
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
                              setCancelTargets([inv]);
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
                          {isOpenInvoice(inv.status) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSendInvoicePdf(inv);
                              }}
                              disabled={busy}
                              className="rounded px-2 py-1 text-xs text-sky-700 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/40"
                              title="Gerar e enviar PDF da fatura via SMS/WhatsApp (conta padrao)"
                            >
                              Enviar PDF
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
                      {section === 'cancelados' && (
                        <div className="flex flex-col items-end gap-1">
                          {inv.cancelled_by && (
                            <span className="text-xs text-gray-400">por {inv.cancelled_by}</span>
                          )}
                          {String(inv.gateway || '').toLowerCase() === 'lytex' &&
                            String(inv.gateway_charge_id || '').trim() && (
                              <button
                                type="button"
                                onClick={() => handleCancelLytexCharge(inv)}
                                disabled={busy}
                                className="rounded px-2 py-1 text-xs font-medium text-[#DC2626] hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-950/30"
                                title="Cancelar o boleto na Lytex"
                              >
                                Cancelar na Lytex
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => handleUncancelTitulo(inv)}
                            disabled={busy}
                            className="rounded px-2 py-1 text-xs font-medium text-[#DC2626] hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-950/30"
                            title="Desfazer cancelamento"
                          >
                            Desfazer
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>

      <PaymentPromiseModal
        open={Boolean(promiseTarget)}
        invoice={promiseTarget}
        promiseMaxDays={promiseMaxDays}
        blockDaysAfterDue={blockDaysAfterDue}
        onClose={() => setPromiseTarget(null)}
        onConfirm={handleCreatePromise}
      />

      <CancelTituloModal
        open={cancelTargets.length > 0}
        tituloLabel={
          cancelTargets.length === 1
            ? `Titulo ${cancelTargets[0].id} — ${fmt(cancelTargets[0].total || cancelTargets[0].amount)} — venc. ${fmtDate(cancelTargets[0].due_date)}`
            : cancelTargets.length > 1
              ? `${cancelTargets.length} titulos selecionados (total ${fmt(
                  cancelTargets.reduce((s, i) => s + Number(i.total || i.amount || 0), 0),
                )})`
              : ''
        }
        onClose={() => setCancelTargets([])}
        onConfirm={handleCancelTitulo}
      />

      <ManualPayModal
        open={Boolean(manualPayTarget)}
        tituloLabel={
          manualPayTarget
            ? `Titulo ${manualPayTarget.id} — ${fmt(manualPayTarget.total || manualPayTarget.amount)} — venc. ${fmtDate(manualPayTarget.due_date)}`
            : ''
        }
        fine={manualPayTarget?.fine}
        interest={manualPayTarget?.interest}
        total={manualPayTarget?.total || manualPayTarget?.amount}
        onClose={() => setManualPayTarget(null)}
        onConfirm={confirmManualPay}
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

      {acordoOpen && (
        <ClientAgreementModal
          invoices={lateInvoices}
          saving={acordoSaving}
          onClose={() => !acordoSaving && setAcordoOpen(false)}
          onSubmit={handleGenerateAcordo}
        />
      )}

      {avulsoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !avulsoSaving && setAvulsoOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-800 dark:bg-[#111111]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="mb-1 text-lg font-semibold">Boleto Avulso</h3>
            <p className="mb-4 text-xs text-gray-500">
              Gera uma cobranca com valor e vencimento definidos manualmente (mesma logica de
              Financeiro → Gerar Faturas).
            </p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-sm font-medium">Contrato *</label>
                <select
                  value={avulsoForm.contractId}
                  onChange={(e) => setAvulsoForm({ ...avulsoForm, contractId: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800"
                >
                  <option value="">Selecione...</option>
                  {billableContracts.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.id} — {c.plan_name || 'Plano'}
                      {c.gateway ? ` — ${String(c.gateway).toUpperCase()}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Valor (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={avulsoForm.amount}
                  onChange={(e) => setAvulsoForm({ ...avulsoForm, amount: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Vencimento *</label>
                <input
                  type="date"
                  value={avulsoForm.dueDate}
                  onChange={(e) => setAvulsoForm({ ...avulsoForm, dueDate: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Observacoes</label>
                <textarea
                  rows={2}
                  value={avulsoForm.notes}
                  onChange={(e) => setAvulsoForm({ ...avulsoForm, notes: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800"
                  placeholder="Opcional — ex.: taxa de adesao, servico avulso..."
                />
              </div>
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-400">
                O valor e o vencimento serao usados exatamente como informados. Pode gerar mesmo se ja
                existir fatura no mesmo mes de referencia.
              </p>
            </div>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                disabled={avulsoSaving}
                onClick={() => setAvulsoOpen(false)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={avulsoSaving}
                onClick={handleGenerateAvulso}
                className="flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
              >
                {avulsoSaving && <Loader2 size={14} className="animate-spin" />}
                Gerar Titulo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
