'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  IoAddOutline,
  IoAlertCircleOutline,
  IoArrowForwardOutline,
  IoCardOutline,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoCopyOutline,
  IoCreateOutline,
  IoCubeOutline,
  IoDocumentOutline,
  IoDocumentTextOutline,
  IoLocationOutline,
  IoOpenOutline,
  IoPencilOutline,
  IoPersonOutline,
  IoPulseOutline,
  IoSyncOutline,
  IoTimeOutline,
} from 'react-icons/io5';
import { getClient } from '@/lib/isp-api';
import { formatDateBr } from '@/lib/format-date';
import { parseCoord } from '@/lib/map-address-query';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatContractInstallAddress } from '@/lib/contract-install-address';
import {
  clientFichaPath,
  resolveClientFichaTab,
  visibleClientFichaTabs,
} from '@/lib/client-ficha-tabs';
import ClientDocumentsTab from '@/components/clients/ClientDocumentsTab';
import ClientNotesTab from '@/components/clients/ClientNotesTab';
import ClientHistoryTab from '@/components/clients/ClientHistoryTab';
import ClientBillingTab from '@/components/clients/ClientBillingTab';
import ClientOccurrencesTab from '@/components/clients/ClientOccurrencesTab';
import ClientStockTab from '@/components/clients/ClientStockTab';
import ClientTrafficTab from '@/components/clients/ClientTrafficTab';
import ClientContractsTab from '@/components/clients/ClientContractsTab';
import { useAuth } from '@/hooks/useAuth';
import { hasModulePermission } from '@/lib/permissions';
import api, { getActivePaymentPromises, getClientBilling } from '@/lib/api';
import {
  downloadSignedDocument,
  getClientSignatureFlags,
  signatureBlobError,
} from '@/lib/contract-signature-api';
import { getActivityLogs, getDocuments, getNotes } from '@/lib/client-tabs-api';
import { getClientOccurrences } from '@/lib/occurrences-api';
import { getContractStock } from '@/lib/stock-api';
import { fmtCurrency, initials } from '@/lib/dashboard-utils';
import { formatCpfCnpj } from '@/lib/portal-utils';

const MapOsmCanvas = dynamic(() => import('@/components/common/MapOsmCanvas'), {
  ssr: false,
});

function formatContractCreatedAt(value: unknown): string {
  if (!value) return '—';
  const raw = value instanceof Date ? value : new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(raw.getTime())) return '—';
  return raw.toLocaleDateString('pt-BR');
}

function clientHeaderStatus(clientStatus: string, contracts: any[]): string {
  if (contracts.some((c) => String(c.status) === 'suspended')) return 'suspended';
  return clientStatus;
}

function unifiedGroupIds(list: any[]): number[] {
  const children = list.filter(
    (c) => c.unified_billing_parent_id != null && c.unified_billing_parent_id !== '',
  );
  if (!children.length) return [];
  const parentId = Number(children[0].unified_billing_parent_id);
  return list
    .filter(
      (c) => Number(c.id) === parentId || Number(c.unified_billing_parent_id) === parentId,
    )
    .map((c) => Number(c.id));
}

function formatDoc(value?: string | null): string {
  if (!value) return '—';
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11 || digits.length === 14) return formatCpfCnpj(digits);
  return value;
}

function calculateAge(birthDate?: string | null): number | null {
  if (!birthDate) return null;
  const raw = String(birthDate).slice(0, 10);
  const [y, m, d] = raw.split('-').map(Number);
  if (!y || !m || !d) return null;
  const today = new Date();
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
    age -= 1;
  }
  return age >= 0 && age < 130 ? age : null;
}

function statusPillMeta(status: string) {
  switch (status) {
    case 'active':
      return {
        label: 'Ativo',
        dot: 'bg-emerald-500',
        cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400',
      };
    case 'suspended':
      return {
        label: 'Suspenso',
        dot: 'bg-amber-500',
        cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400',
      };
    case 'cancelled':
      return {
        label: 'Cancelado',
        dot: 'bg-rose-500',
        cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400',
      };
    default:
      return {
        label: 'Inativo',
        dot: 'bg-gray-400',
        cls: 'bg-gray-100 text-gray-600 dark:bg-white/[0.08] dark:text-white/60',
      };
  }
}

const TAB_ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  dados: IoPersonOutline,
  contratos: IoDocumentTextOutline,
  equipamentos: IoCubeOutline,
  financeiro: IoCardOutline,
  trafego: IoPulseOutline,
  ocorrencias: IoAlertCircleOutline,
  documentos: IoDocumentOutline,
  anotacoes: IoCreateOutline,
  historico: IoTimeOutline,
};

const TAB_LABELS: Record<string, string> = {
  dados: 'Dados',
  contratos: 'Contratos',
  equipamentos: 'Equipamentos',
  financeiro: 'Títulos',
  trafego: 'Extrato',
  ocorrencias: 'Ocorrências',
  documentos: 'Documentos',
  anotacoes: 'Anotações',
  historico: 'Histórico',
};

type OverviewSummary = {
  invoicesTotal: number | null;
  invoicesPending: number;
  invoicesOverdue: number;
  invoicesPaid: number;
  nextDueDate: string | null;
  occurrencesCount: number | null;
  occurrencesOpen: number;
  documentsCount: number | null;
  notesCount: number | null;
  historyCount: number | null;
  lastHistory: { action?: string; created_at?: string } | null;
  equipmentCount: number | null;
};

const emptySummary: OverviewSummary = {
  invoicesTotal: null,
  invoicesPending: 0,
  invoicesOverdue: 0,
  invoicesPaid: 0,
  nextDueDate: null,
  occurrencesCount: null,
  occurrencesOpen: 0,
  documentsCount: null,
  notesCount: null,
  historyCount: null,
  lastHistory: null,
  equipmentCount: null,
};

export default function ClienteDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { permissions } = useAuth();
  const canEditClient = hasModulePermission(permissions, 'clients', 'edit');
  const canViewFinancial = hasModulePermission(permissions, 'financial', 'view');
  const canViewOs = hasModulePermission(permissions, 'service_orders', 'view');
  const canViewStock = hasModulePermission(permissions, 'stock', 'view');

  const [client, setClient] = useState<any>(null);
  const [contracts, setContracts] = useState<any[]>([]);
  const [summary, setSummary] = useState<OverviewSummary>(emptySummary);
  const [contractPromises, setContractPromises] = useState<
    Record<string, { promised_date: string }>
  >({});
  const tabFromUrl = searchParams.get('tab') || 'dados';
  const [tab, setTab] = useState(() => resolveClientFichaTab(tabFromUrl, permissions));
  const [copiedContractId, setCopiedContractId] = useState<number | string | null>(null);
  const [signedFlags, setSignedFlags] = useState<Record<string, { comodato: boolean }>>({});
  const [openingDoc, setOpeningDoc] = useState('');
  const [loadState, setLoadState] = useState<'loading' | 'ok' | 'not-found' | 'error'>('loading');
  const [unifiedEnabled, setUnifiedEnabled] = useState(false);
  const [unifiedSelectedIds, setUnifiedSelectedIds] = useState<number[]>([]);
  const [unifiedSaving, setUnifiedSaving] = useState(false);
  const [unifiedMessage, setUnifiedMessage] = useState<string | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [mapModalTarget, setMapModalTarget] = useState<{
    lat: number;
    lng: number;
    label?: string;
  } | null>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: globalThis.MouseEvent) => {
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        setActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    if (!id) return;
    setLoadState('loading');
    setClient(null);
    setContracts([]);
    setSummary(emptySummary);

    getClient(id as string)
      .then((r) => {
        setClient(r.data);
        setLoadState('ok');
      })
      .catch((err) => {
        setLoadState(err?.response?.status === 404 ? 'not-found' : 'error');
      });

    api
      .get(`/isp/contracts/client/${id}`)
      .then((r) => setContracts(Array.isArray(r.data) ? r.data : []))
      .catch(() => {});

    getClientSignatureFlags(id as string)
      .then((r) => {
        const map: Record<string, { comodato: boolean }> = {};
        (Array.isArray(r.data) ? r.data : []).forEach((row) => {
          if (row.status === 'signed') map[String(row.contractId)] = { comodato: row.comodato };
        });
        setSignedFlags(map);
      })
      .catch(() => setSignedFlags({}));
  }, [id]);

  // Carrega resumos das abas em paralelo para Visão Geral + badges de contagem
  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    const loadSummaries = async () => {
      const clientIdStr = String(id);
      const [billingRes, occRes, docsRes, notesRes, historyRes] = await Promise.allSettled([
        canViewFinancial ? getClientBilling(clientIdStr) : Promise.resolve(null),
        canViewOs ? getClientOccurrences(clientIdStr) : Promise.resolve(null),
        getDocuments(clientIdStr),
        getNotes(clientIdStr),
        getActivityLogs(clientIdStr, 20, 0),
      ]);

      if (cancelled) return;

      setSummary((prev) => {
        const next = { ...prev };

        if (billingRes.status === 'fulfilled' && billingRes.value?.data) {
          const invs: any[] = Array.isArray(billingRes.value.data) ? billingRes.value.data : [];
          const pending = invs.filter((i) => i.status === 'pending');
          const overdue = invs.filter((i) => i.status === 'overdue');
          const paid = invs.filter((i) => i.status === 'paid');
          const upcoming = [...pending, ...overdue]
            .filter((i) => i.due_date)
            .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));

          next.invoicesTotal = invs.length;
          next.invoicesPending = pending.length;
          next.invoicesOverdue = overdue.length;
          next.invoicesPaid = paid.length;
          next.nextDueDate = upcoming[0]?.due_date ? formatDateBr(upcoming[0].due_date) : null;
        }

        if (occRes.status === 'fulfilled' && occRes.value?.data) {
          const occs: any[] = Array.isArray(occRes.value.data) ? occRes.value.data : [];
          next.occurrencesCount = occs.length;
          next.occurrencesOpen = occs.filter(
            (o) => o.status === 'open' || o.status === 'in_progress' || o.status === 'aberta',
          ).length;
        }

        if (docsRes.status === 'fulfilled' && docsRes.value?.data) {
          const docs = Array.isArray(docsRes.value.data) ? docsRes.value.data : [];
          next.documentsCount = docs.length;
        }

        if (notesRes.status === 'fulfilled' && notesRes.value?.data) {
          const notes = Array.isArray(notesRes.value.data) ? notesRes.value.data : [];
          next.notesCount = notes.length;
        }

        if (historyRes.status === 'fulfilled' && historyRes.value?.data) {
          const logs = Array.isArray(historyRes.value.data) ? historyRes.value.data : [];
          next.historyCount = logs.length;
          next.lastHistory = logs[0] || null;
        }

        return next;
      });
    };

    loadSummaries();
    return () => {
      cancelled = true;
    };
  }, [id, canViewFinancial, canViewOs]);

  // Conta equipamentos instalados nos contratos do cliente
  useEffect(() => {
    if (!canViewStock || contracts.length === 0) {
      setSummary((prev) => ({ ...prev, equipmentCount: canViewStock ? 0 : null }));
      return;
    }
    let cancelled = false;
    Promise.allSettled(contracts.map((c) => getContractStock(c.id))).then((results) => {
      if (cancelled) return;
      let installed = 0;
      results.forEach((res) => {
        if (res.status === 'fulfilled' && res.value?.data) {
          const rows = Array.isArray(res.value.data)
            ? res.value.data
            : Array.isArray(res.value.data?.installed)
              ? res.value.data.installed
              : [];
          installed += rows.filter((r: any) => !r.removed_at && r.status !== 'returned').length;
        }
      });
      setSummary((prev) => ({ ...prev, equipmentCount: installed }));
    });
    return () => {
      cancelled = true;
    };
  }, [contracts, canViewStock]);

  const reloadContracts = useCallback(() => {
    if (!id) return;
    api
      .get(`/isp/contracts/client/${id}`)
      .then((r) => setContracts(Array.isArray(r.data) ? r.data : []))
      .catch(() => {});
  }, [id]);

  const openSignedDocument = async (contractId: number | string, kind: 'contrato' | 'comodato') => {
    setOpeningDoc(`${contractId}:${kind}`);
    try {
      const response = await downloadSignedDocument(contractId, kind);
      const url = URL.createObjectURL(response.data);
      window.open(url, '_blank', 'noopener');
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      alert(await signatureBlobError(error, 'Não foi possível abrir o documento assinado.'));
    } finally {
      setOpeningDoc('');
    }
  };

  useEffect(() => {
    const ids = unifiedGroupIds(contracts);
    setUnifiedEnabled(ids.length > 0);
    setUnifiedSelectedIds(ids);
  }, [contracts]);

  useEffect(() => {
    getActivePaymentPromises()
      .then((r) => {
        const map: Record<string, { promised_date: string }> = {};
        (Array.isArray(r.data) ? r.data : []).forEach(
          (p: { contract_id: number; promised_date: string }) => {
            map[String(p.contract_id)] = { promised_date: p.promised_date };
          },
        );
        setContractPromises(map);
      })
      .catch(() => setContractPromises({}));
  }, [contracts.length]);

  useEffect(() => {
    setTab(resolveClientFichaTab(tabFromUrl, permissions));
  }, [tabFromUrl, permissions]);

  const primaryContract = useMemo(() => {
    return (
      contracts.find((c) => c.status === 'active') ||
      contracts.find((c) => c.status === 'suspended') ||
      contracts[0] ||
      null
    );
  }, [contracts]);

  const lat = parseCoord(client?.address_lat);
  const lng = parseCoord(client?.address_lng);
  const hasCoords = typeof lat === 'number' && typeof lng === 'number';

  if (loadState === 'loading') {
    return (
      <div className="flex justify-center py-16">
        <IoSyncOutline size={26} className="animate-spin text-gray-400" />
      </div>
    );
  }

  if (loadState === 'not-found') {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-16 text-center">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Cliente não encontrado</h1>
        <p className="text-sm text-gray-500 dark:text-white/55">
          O cliente #{id} não existe neste provedor. Isso pode ocorrer após uma reimportação MK-Auth
          ou se o link estiver desatualizado.
        </p>
        <button type="button" onClick={() => router.push('/clientes')} className="btn-primary">
          Voltar para lista de clientes
        </button>
      </div>
    );
  }

  if (loadState === 'error' || !client) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-16 text-center">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Erro ao carregar cliente</h1>
        <button type="button" onClick={() => router.push('/clientes')} className="btn-primary">
          Voltar para lista de clientes
        </button>
      </div>
    );
  }

  const headerStatus = clientHeaderStatus(client.status, contracts);
  const statusMeta = statusPillMeta(headerStatus);
  const birthAge = calculateAge(client.birth_date);

  const isSkipAutoBilling = (c: { skip_auto_billing?: number | boolean | null }) =>
    Number(c.skip_auto_billing) === 1 || c.skip_auto_billing === true;

  const unifyableContracts = contracts.filter((c: any) => c.status !== 'cancelled');

  const saveUnifiedBilling = async () => {
    if (!id) return;
    setUnifiedSaving(true);
    setUnifiedMessage(null);
    try {
      const res = await api.put(`/isp/contracts/client/${id}/cobranca-unificada`, {
        enabled: unifiedEnabled,
        contract_ids: unifiedEnabled ? unifiedSelectedIds : [],
      });
      setUnifiedMessage(res.data?.message || 'Cobrança unificada salva');
      const r = await api.get(`/isp/contracts/client/${id}`);
      setContracts(r.data);
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setUnifiedMessage(
        Array.isArray(msg) ? msg.join(', ') : msg || 'Não foi possível salvar a cobrança unificada',
      );
    } finally {
      setUnifiedSaving(false);
    }
  };

  const copyContractSummary = async (e: MouseEvent | null, c: any) => {
    e?.stopPropagation();
    e?.preventDefault();
    const address = formatContractInstallAddress(c).line;
    const text = [
      `Nome: ${client.name || '-'}`,
      `Login: ${c.pppoe_username || '-'}`,
      `Senha: ${c.pppoe_password || '-'}`,
      `Plano: ${c.plan_name || '-'}`,
      `Endereço: ${address || '-'}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedContractId(c.id);
      window.setTimeout(() => setCopiedContractId(null), 2000);
    } catch {
      alert('Não foi possível copiar o resumo.');
    }
  };

  const visibleTabs = visibleClientFichaTabs(permissions);

  const handleClientTabChange = (tabId: string) => {
    setTab(tabId);
    router.push(clientFichaPath(id as string, tabId), { scroll: false });
  };

  const tabCountFor = (tabId: string): number | null => {
    switch (tabId) {
      case 'contratos':
        return contracts.length;
      case 'equipamentos':
        return summary.equipmentCount;
      case 'financeiro':
        return summary.invoicesTotal;
      case 'ocorrencias':
        return summary.occurrencesCount;
      case 'documentos':
        return summary.documentsCount;
      case 'historico':
        return summary.historyCount;
      default:
        return null;
    }
  };

  const docLabel =
    String(client.cpf_cnpj || '').replace(/\D/g, '').length === 14 ? 'CNPJ' : 'CPF';

  return (
    <div className="space-y-5">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs font-medium text-gray-400 dark:text-white/45"
      >
        <Link href="/clientes" className="transition-colors hover:text-gray-800 dark:hover:text-white">
          Clientes
        </Link>
        <span>/</span>
        <span className="truncate font-semibold text-gray-800 dark:text-white">{client.name}</span>
      </nav>

      {/* Card Header do Cliente com 4 KPIs */}
      <section className="provix-panel !p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-black/[0.06] pb-5 dark:border-white/[0.08]">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full bg-[#111215] text-lg font-bold text-white dark:bg-primary">
              {initials(client.name || '?')}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="truncate text-lg font-bold uppercase tracking-tight text-gray-900 sm:text-xl dark:text-white">
                  {client.name}
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.cls}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                  {statusMeta.label}
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 tabular-nums dark:text-white/50">
                {client.cpf_cnpj && (
                  <span>
                    {docLabel} {formatDoc(client.cpf_cnpj)}
                  </span>
                )}
                <span>•</span>
                <span>ID #{client.id}</span>
                {client.created_at && (
                  <>
                    <span>•</span>
                    <span>Cliente desde {formatContractCreatedAt(client.created_at)}</span>
                  </>
                )}
                {(client.whatsapp || client.phone) && (
                  <>
                    <span>•</span>
                    <span>{client.whatsapp || client.phone}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Botões Editar + Ações */}
          <div className="flex flex-shrink-0 items-center gap-2">
            {canEditClient && (
              <button
                type="button"
                onClick={() => router.push(`/clientes/${id}/editar`)}
                className="btn-primary !px-4 !py-2 !text-xs font-semibold"
              >
                <IoPencilOutline size={14} />
                Editar
              </button>
            )}

            <div ref={actionsRef} className="relative">
              <button
                type="button"
                onClick={() => setActionsOpen((prev) => !prev)}
                className="btn-neutral !px-4 !py-2 !text-xs font-semibold"
              >
                Ações
                <IoChevronDownOutline size={13} />
              </button>

              {actionsOpen && (
                <div className="absolute right-0 top-11 z-40 w-56 overflow-hidden rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-[#15171C]">
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      router.push(`/contratos/novo?clientId=${id}`);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                  >
                    <IoAddOutline size={15} />
                    <span>Novo Contrato</span>
                  </button>

                  {primaryContract && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionsOpen(false);
                        void copyContractSummary(null, primaryContract);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                    >
                      <IoCopyOutline size={15} />
                      <span>Copiar resumo PPPoE</span>
                    </button>
                  )}

                  {canViewFinancial && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionsOpen(false);
                        handleClientTabChange('financeiro');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                    >
                      <IoCardOutline size={15} />
                      <span>Ver Títulos</span>
                    </button>
                  )}

                  {canViewOs && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionsOpen(false);
                        handleClientTabChange('ocorrencias');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                    >
                      <IoAlertCircleOutline size={15} />
                      <span>Abrir Ocorrências</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Faixa de 4 KPIs resumidos */}
        <div className="grid grid-cols-2 gap-4 pt-4 sm:grid-cols-4">
          <div>
            <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">Contrato</div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-gray-900 dark:text-white">
              {primaryContract ? (
                <>
                  <span>{primaryContract.plan_name || 'Sem plano'}</span>
                  <span
                    className={
                      primaryContract.status === 'active'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : primaryContract.status === 'suspended'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-gray-400'
                    }
                  >
                    • {statusPillMeta(primaryContract.status).label}
                  </span>
                </>
              ) : (
                <span className="text-gray-400">Sem contrato</span>
              )}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
              Financeiro
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-gray-900 tabular-nums dark:text-white">
              <span>{primaryContract ? fmtCurrency(+primaryContract.price || 0) : '—'}</span>
              {summary.invoicesOverdue > 0 ? (
                <span className="text-rose-600 dark:text-rose-400">
                  • {summary.invoicesOverdue} vencida{summary.invoicesOverdue > 1 ? 's' : ''}
                </span>
              ) : summary.invoicesTotal !== null ? (
                <span className="text-emerald-600 dark:text-emerald-400">• Em dia</span>
              ) : null}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">Conexão</div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-gray-900 dark:text-white">
              <span className="truncate">{primaryContract?.pppoe_username || '—'}</span>
              {primaryContract && (
                <span
                  className={
                    primaryContract.is_online
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-gray-400'
                  }
                >
                  • {primaryContract.is_online ? 'Online' : 'Offline'}
                </span>
              )}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
              Último registro
            </div>
            <div className="mt-1 text-xs font-semibold text-gray-900 tabular-nums dark:text-white">
              {formatContractCreatedAt(summary.lastHistory?.created_at || client.created_at)}
            </div>
          </div>
        </div>
      </section>

      {/* Barra de Abas Editorial com ícones Ionicons e contadores */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        {visibleTabs.map((t) => {
          const Icon = TAB_ICONS[t.id] || IoDocumentOutline;
          const active = tab === t.id;
          const count = tabCountFor(t.id);
          const label = TAB_LABELS[t.id] || t.label;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => handleClientTabChange(t.id)}
              className={`inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#111215] text-white shadow-sm dark:bg-white dark:text-[#111215]'
                  : 'text-gray-600 hover:bg-black/[0.05] hover:text-gray-900 dark:text-white/65 dark:hover:bg-white/[0.07] dark:hover:text-white'
              }`}
            >
              <Icon size={15} />
              <span>{label}</span>
              {count !== null && (
                <span
                  className={
                    active ? 'text-white/75 dark:text-[#111215]/75' : 'text-gray-400 dark:text-white/40'
                  }
                >
                  ({count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ABA DADOS: Layout editorial 2 colunas (Dados Cadastrais + Visão Geral) */}
      {tab === 'dados' && (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          {/* Card Principal: Dados Cadastrais */}
          <section className="provix-panel !p-6 sm:!p-7 xl:col-span-8">
            <h2 className="text-[16px] font-bold text-gray-900 dark:text-white">
              Dados Cadastrais
            </h2>

            {/* Subseção: Dados Pessoais */}
            <div className="mt-5">
              <h3 className="text-xs font-bold text-gray-800 dark:text-white/85">
                Dados Pessoais
              </h3>
              <div className="mt-3.5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                <div>
                  <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Nome
                  </div>
                  <div className="mt-0.5 text-[13px] font-semibold text-gray-900 dark:text-white">
                    {client.name || '—'}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                    {docLabel}
                  </div>
                  <div className="mt-0.5 text-[13px] font-semibold text-gray-900 tabular-nums dark:text-white">
                    {formatDoc(client.cpf_cnpj)}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                    RG
                  </div>
                  <div className="mt-0.5 text-[13px] font-medium text-gray-800 dark:text-white/85">
                    {client.rg || '—'}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Nascimento
                  </div>
                  <div className="mt-0.5 text-[13px] font-medium text-gray-800 tabular-nums dark:text-white/85">
                    {client.birth_date
                      ? `${formatDateBr(client.birth_date)}${birthAge !== null ? ` (${birthAge} anos)` : ''}`
                      : '—'}
                  </div>
                </div>

                {(client.person_type === 'pj' || client.inscricao_estadual) && (
                  <div>
                    <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                      Inscrição Estadual
                    </div>
                    <div className="mt-0.5 text-[13px] font-medium text-gray-800 tabular-nums dark:text-white/85">
                      {client.inscricao_estadual || '—'}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="my-6 border-t border-black/[0.06] dark:border-white/[0.08]" />

            {/* Subseção: Contato */}
            <div>
              <h3 className="text-xs font-bold text-gray-800 dark:text-white/85">Contato</h3>
              <div className="mt-3.5 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-3">
                <div>
                  <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                    E-mail
                  </div>
                  <div className="mt-0.5 truncate text-[13px] font-medium text-gray-900 dark:text-white">
                    {client.email || '—'}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Telefone
                  </div>
                  <div className="mt-0.5 text-[13px] font-medium text-gray-900 tabular-nums dark:text-white">
                    {client.phone || '—'}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                    WhatsApp
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-gray-900 tabular-nums dark:text-white">
                    <span>{client.whatsapp || '—'}</span>
                    {client.whatsapp && (
                      <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        • Disponível
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="my-6 border-t border-black/[0.06] dark:border-white/[0.08]" />

            {/* Subseção: Endereço & Localização */}
            <div>
              <h3 className="text-xs font-bold text-gray-800 dark:text-white/85">
                Endereço &amp; Localização
              </h3>

              <div className="mt-3.5 grid grid-cols-1 items-center gap-5 md:grid-cols-12">
                <div className="md:col-span-6">
                  <p className="text-[13px] font-semibold leading-relaxed text-gray-900 dark:text-white">
                    {client.address_street || 'Endereço não informado'}
                    {client.address_number ? `, ${client.address_number}` : ''}
                    {client.address_complement ? ` — ${client.address_complement}` : ''}
                  </p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-white/55">
                    {[
                      client.address_neighborhood,
                      [client.address_city, client.address_state].filter(Boolean).join(' - '),
                      client.address_zip,
                    ]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </p>
                </div>

                {/* Mini mapa embutido */}
                <div className="md:col-span-6">
                  {hasCoords ? (
                    <div className="relative overflow-hidden rounded-2xl border border-black/[0.08] dark:border-white/10">
                      <div className="pointer-events-none">
                        <MapOsmCanvas
                          height="148px"
                          center={{ lat, lng }}
                          marker={{ lat, lng }}
                          markerDraggable={false}
                          onMarkerDragEnd={() => {}}
                        />
                      </div>

                      <div className="absolute right-2.5 top-2.5 z-[400] rounded-lg bg-white/95 px-2.5 py-1 font-mono text-[10px] font-semibold text-gray-800 shadow-sm dark:bg-[#15171C]/95 dark:text-white">
                        {lat.toFixed(6)}, {lng.toFixed(6)}
                      </div>

                      <button
                        type="button"
                        onClick={() => setMapModalOpen(true)}
                        className="absolute bottom-2.5 right-2.5 z-[400] inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-gray-800 shadow-sm transition-colors hover:bg-white dark:bg-[#15171C]/95 dark:text-white"
                      >
                        Ver mapa
                        <IoOpenOutline size={12} />
                      </button>
                    </div>
                  ) : (
                    <div className="flex h-[132px] flex-col items-center justify-center rounded-2xl border border-dashed border-black/10 bg-[#F9FAFB] px-4 text-center dark:border-white/10 dark:bg-white/[0.02]">
                      <IoLocationOutline size={20} className="mb-1.5 text-gray-400" />
                      <span className="text-xs font-medium text-gray-500 dark:text-white/50">
                        Localização no mapa não definida
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Card Lateral: Visão Geral (Resumo rápido das demais abas) */}
          <aside className="provix-panel !p-6 xl:col-span-4">
            <h2 className="text-[15px] font-bold text-gray-900 dark:text-white">Visão Geral</h2>
            <p className="mt-0.5 text-xs text-gray-400 dark:text-white/45">
              Resumo rápido das demais abas
            </p>

            <div className="mt-5 space-y-4">
              {/* Contratos */}
              <button
                type="button"
                onClick={() => handleClientTabChange('contratos')}
                className="flex w-full items-start gap-3 rounded-xl p-1.5 -m-1.5 text-left transition-colors hover:bg-[#F5F6F8] dark:hover:bg-white/[0.04]"
              >
                <IoDocumentTextOutline
                  size={17}
                  className="mt-0.5 flex-shrink-0 text-gray-600 dark:text-white/70"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-gray-900 dark:text-white">Contratos</div>
                  <div className="mt-0.5 text-xs text-gray-500 dark:text-white/55">
                    {primaryContract
                      ? `${primaryContract.plan_name || 'Plano'} · ${statusPillMeta(primaryContract.status).label} · ${fmtCurrency(+primaryContract.price || 0)} (Venc. Dia ${primaryContract.due_day})`
                      : 'Nenhum contrato cadastrado'}
                  </div>
                </div>
              </button>

              {/* Equipamentos */}
              {canViewStock && (
                <button
                  type="button"
                  onClick={() => handleClientTabChange('equipamentos')}
                  className="flex w-full items-start gap-3 rounded-xl p-1.5 -m-1.5 text-left transition-colors hover:bg-[#F5F6F8] dark:hover:bg-white/[0.04]"
                >
                  <IoCubeOutline
                    size={17}
                    className="mt-0.5 flex-shrink-0 text-gray-600 dark:text-white/70"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-gray-900 dark:text-white">
                      Equipamentos
                    </div>
                    <div className="mt-0.5 text-xs text-gray-500 dark:text-white/55">
                      {summary.equipmentCount && summary.equipmentCount > 0
                        ? `${summary.equipmentCount} equipamento${summary.equipmentCount > 1 ? 's' : ''} instalado${summary.equipmentCount > 1 ? 's' : ''}`
                        : 'Nenhum equipamento instalado'}
                    </div>
                  </div>
                </button>
              )}

              {/* Títulos */}
              {canViewFinancial && (
                <button
                  type="button"
                  onClick={() => handleClientTabChange('financeiro')}
                  className="flex w-full items-start gap-3 rounded-xl p-1.5 -m-1.5 text-left transition-colors hover:bg-[#F5F6F8] dark:hover:bg-white/[0.04]"
                >
                  <IoCardOutline
                    size={17}
                    className="mt-0.5 flex-shrink-0 text-gray-600 dark:text-white/70"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-gray-900 dark:text-white">Títulos</div>
                    <div className="mt-0.5 text-xs text-gray-500 dark:text-white/55">
                      {summary.invoicesTotal === null
                        ? 'Carregando...'
                        : summary.invoicesTotal === 0
                          ? 'Nenhum título gerado'
                          : `${summary.invoicesPending + summary.invoicesOverdue} em aberto · ${summary.invoicesPaid} pagos${summary.nextDueDate ? ` (Próximo: ${summary.nextDueDate})` : ''}`}
                    </div>
                  </div>
                </button>
              )}

              {/* Tráfego */}
              <button
                type="button"
                onClick={() => handleClientTabChange('trafego')}
                className="flex w-full items-start gap-3 rounded-xl p-1.5 -m-1.5 text-left transition-colors hover:bg-[#F5F6F8] dark:hover:bg-white/[0.04]"
              >
                <IoPulseOutline
                  size={17}
                  className="mt-0.5 flex-shrink-0 text-gray-600 dark:text-white/70"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-gray-900 dark:text-white">Tráfego</div>
                  <div className="mt-0.5 text-xs text-gray-500 dark:text-white/55">
                    {primaryContract?.pppoe_username
                      ? `PPPoE ${primaryContract.pppoe_username} · ${primaryContract.is_online ? 'Conectado' : 'Desconectado'}`
                      : 'Sem login PPPoE vinculado'}
                  </div>
                </div>
              </button>

              {/* Ocorrências */}
              {canViewOs && (
                <button
                  type="button"
                  onClick={() => handleClientTabChange('ocorrencias')}
                  className="flex w-full items-start gap-3 rounded-xl p-1.5 -m-1.5 text-left transition-colors hover:bg-[#F5F6F8] dark:hover:bg-white/[0.04]"
                >
                  <IoAlertCircleOutline
                    size={17}
                    className="mt-0.5 flex-shrink-0 text-gray-600 dark:text-white/70"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-gray-900 dark:text-white">
                      Ocorrências
                    </div>
                    <div className="mt-0.5 text-xs text-gray-500 dark:text-white/55">
                      {summary.occurrencesCount === null
                        ? 'Carregando...'
                        : summary.occurrencesCount === 0
                          ? 'Sem ocorrências registradas'
                          : `${summary.occurrencesCount} registrada${summary.occurrencesCount > 1 ? 's' : ''}${summary.occurrencesOpen > 0 ? ` · ${summary.occurrencesOpen} aberta(s)` : ''}`}
                    </div>
                  </div>
                </button>
              )}

              {/* Documentos & Notas */}
              <button
                type="button"
                onClick={() => handleClientTabChange('documentos')}
                className="flex w-full items-start gap-3 rounded-xl p-1.5 -m-1.5 text-left transition-colors hover:bg-[#F5F6F8] dark:hover:bg-white/[0.04]"
              >
                <IoDocumentOutline
                  size={17}
                  className="mt-0.5 flex-shrink-0 text-gray-600 dark:text-white/70"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-gray-900 dark:text-white">
                    Documentos &amp; Notas
                  </div>
                  <div className="mt-0.5 text-xs text-gray-500 dark:text-white/55">
                    {(summary.documentsCount || 0) === 0 && (summary.notesCount || 0) === 0
                      ? 'Nenhum arquivo ou anotação'
                      : `${summary.documentsCount || 0} arquivo(s) · ${summary.notesCount || 0} anotação(ões)`}
                  </div>
                </div>
              </button>

              {/* Histórico */}
              <button
                type="button"
                onClick={() => handleClientTabChange('historico')}
                className="flex w-full items-start gap-3 rounded-xl p-1.5 -m-1.5 text-left transition-colors hover:bg-[#F5F6F8] dark:hover:bg-white/[0.04]"
              >
                <IoTimeOutline
                  size={17}
                  className="mt-0.5 flex-shrink-0 text-gray-600 dark:text-white/70"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-gray-900 dark:text-white">Histórico</div>
                  <div className="mt-0.5 truncate text-xs text-gray-500 dark:text-white/55">
                    {summary.lastHistory
                      ? `${formatContractCreatedAt(summary.lastHistory.created_at)} — ${summary.lastHistory.action || 'Registro'}`
                      : 'Sem registros recentes'}
                  </div>
                </div>
              </button>
            </div>

            <div className="mt-5 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => handleClientTabChange('historico')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-900 transition-colors hover:text-primary-ink dark:text-white"
              >
                <span>Ver histórico completo</span>
                <IoArrowForwardOutline size={13} />
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ABA CONTRATOS */}
      {tab === 'contratos' && (
        <ClientContractsTab
          clientId={String(id)}
          client={client}
          contracts={contracts}
          unifyableContracts={unifyableContracts}
          unifiedEnabled={unifiedEnabled}
          setUnifiedEnabled={setUnifiedEnabled}
          unifiedSelectedIds={unifiedSelectedIds}
          setUnifiedSelectedIds={setUnifiedSelectedIds}
          unifiedSaving={unifiedSaving}
          unifiedMessage={unifiedMessage}
          setUnifiedMessage={setUnifiedMessage}
          saveUnifiedBilling={saveUnifiedBilling}
          signedFlags={signedFlags}
          openingDoc={openingDoc}
          openSignedDocument={openSignedDocument}
          contractPromises={contractPromises}
          copiedContractId={copiedContractId}
          copyContractSummary={copyContractSummary}
          onReloadContracts={reloadContracts}
          onOpenTraffic={() => handleClientTabChange('trafego')}
          onOpenMap={(target) => {
            setMapModalTarget(target || null);
            setMapModalOpen(true);
          }}
        />
      )}

      {tab === 'equipamentos' && (
        <ClientStockTab clientId={id as string} contracts={contracts} />
      )}

      {tab === 'financeiro' && (
        <ClientBillingTab clientId={id as string} clientName={client.name} contracts={contracts} />
      )}

      {tab === 'trafego' && (
        <ClientTrafficTab clientId={id as string} clientName={client.name} contracts={contracts} />
      )}

      {tab === 'ocorrencias' && (
        <ClientOccurrencesTab
          clientId={id as string}
          clientName={client.name}
          contracts={contracts}
        />
      )}

      {tab === 'documentos' && (
        <ClientDocumentsTab clientId={id as string} contracts={contracts} />
      )}

      {tab === 'anotacoes' && <ClientNotesTab clientId={id as string} contracts={contracts} />}

      {tab === 'historico' && <ClientHistoryTab clientId={id as string} />}

      {/* Modal de mapa expandido */}
      {mapModalOpen && (mapModalTarget || hasCoords) && (() => {
        const modalLat = mapModalTarget ? mapModalTarget.lat : lat!;
        const modalLng = mapModalTarget ? mapModalTarget.lng : lng!;
        const modalLabel = mapModalTarget?.label || `Localização — ${client.name}`;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setMapModalOpen(false);
                setMapModalTarget(null);
              }
            }}
          >
            <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-black/10 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">{modalLabel}</h3>
                  <p className="font-mono text-xs text-gray-500 dark:text-white/50">
                    {modalLat.toFixed(6)}, {modalLng.toFixed(6)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMapModalOpen(false);
                    setMapModalTarget(null);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-black/10 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:border-white/10 dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white"
                  aria-label="Fechar mapa"
                >
                  <IoCloseOutline size={18} />
                </button>
              </div>
              <MapOsmCanvas
                height="420px"
                center={{ lat: modalLat, lng: modalLng }}
                marker={{ lat: modalLat, lng: modalLng }}
                markerDraggable={false}
                onMarkerDragEnd={() => {}}
              />
            </div>
          </div>
        );
      })()}
    </div>
  );
}
