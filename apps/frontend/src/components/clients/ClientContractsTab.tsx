'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  IoAddOutline,
  IoArrowForwardOutline,
  IoBanOutline,
  IoCalendarOutline,
  IoCashOutline,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoCopyOutline,
  IoCreateOutline,
  IoDocumentTextOutline,
  IoEyeOffOutline,
  IoEyeOutline,
  IoFlashOutline,
  IoGitNetworkOutline,
  IoKeyOutline,
  IoLocationOutline,
  IoMapOutline,
  IoOpenOutline,
  IoPersonOutline,
  IoPulseOutline,
  IoSettingsOutline,
  IoShuffleOutline,
  IoSyncOutline,
  IoTrashOutline,
} from 'react-icons/io5';
import {
  deleteContract,
  getContractOpenInvoices,
  getPppoeSession,
  reactivateContract,
  restartPppoeSession,
  syncContractMikrotik,
  updateContractStatus,
  updatePppoeCredentials,
} from '@/lib/isp-api';
import { getContractStock, type ContractStockEntry } from '@/lib/stock-api';
import { getInternalConfig } from '@/lib/api';
import { formatContractInstallAddress } from '@/lib/contract-install-address';
import { fmtCurrency } from '@/lib/dashboard-utils';
import { generateAlphanumericPassword } from '@/lib/cnpj-lookup';
import { parseCoord } from '@/lib/map-address-query';
import { CarneModal } from '@/components/clients/CarneModal';
import PaymentPromiseBadge from '@/components/clients/PaymentPromiseBadge';
import ContractFullSheet from '@/components/contracts/ContractFullSheet';
import { useToast } from '@/components/ui/Toast';

type ClientSummary = {
  id: number | string;
  name?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_neighborhood?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_zip?: string | null;
  address_lat?: number | string | null;
  address_lng?: number | string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
};

type PppoeSessionInfo = {
  online?: boolean;
  ip_address?: string | null;
  uptime?: string | null;
  caller_id?: string | null;
  bound_mac?: string | null;
  nas_name?: string | null;
  interface_name?: string | null;
  interface?: string | null;
  fetchedAt: number;
};

type OpenInvoice = {
  id: number;
  reference_month?: string | null;
  due_date?: string | null;
  total: number;
  status: string;
};

type Props = {
  clientId: string;
  client: ClientSummary;
  contracts: any[];
  unifyableContracts: any[];
  unifiedEnabled: boolean;
  setUnifiedEnabled: (v: boolean) => void;
  unifiedSelectedIds: number[];
  setUnifiedSelectedIds: (v: number[]) => void;
  unifiedSaving: boolean;
  unifiedMessage: string | null;
  setUnifiedMessage: (v: string | null) => void;
  saveUnifiedBilling: () => void;
  signedFlags: Record<string, { comodato: boolean }>;
  openingDoc: string;
  openSignedDocument: (contractId: number | string, tipo: 'contrato' | 'comodato') => void;
  contractPromises: Record<string, { promised_date: string }>;
  copiedContractId: number | string | null;
  copyContractSummary: (e: MouseEvent | null, contract: any) => void;
  onReloadContracts: () => void;
  onOpenTraffic: () => void;
  onOpenMap: (coords?: { lat: number; lng: number; label?: string }) => void;
};

const STATUS_OPTIONS = [
  { value: 'active', label: 'Ativo' },
  { value: 'suspended', label: 'Suspenso' },
  { value: 'inactive', label: 'Inativo' },
  { value: 'cancelled', label: 'Cancelado' },
] as const;

const INVOICE_STATUS: Record<string, string> = {
  pending: 'Pendente',
  overdue: 'Vencida',
  open: 'Aberta',
};

function apiMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { message?: string | string[] } } };
  const message = err.response?.data?.message;
  if (Array.isArray(message)) return message.join(' ');
  return message || fallback;
}

function formatDateShort(value: unknown): string {
  if (!value) return '—';
  const raw = value instanceof Date ? value : new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(raw.getTime())) return '—';
  return raw.toLocaleDateString('pt-BR');
}

function formatDue(value: unknown): string {
  if (!value) return '-';
  const raw = String(value).slice(0, 10);
  const [year, month, day] = raw.split('-');
  if (!year || !month || !day) return raw;
  return `${day}/${month}/${year}`;
}

function isSkipAutoBilling(c: any): boolean {
  return c?.skip_auto_billing === 1 || c?.skip_auto_billing === true || c?.skip_auto_billing === '1';
}

function statusPillMeta(status: string): { label: string; bg: string; text: string; dot: string } {
  switch (status) {
    case 'active':
      return {
        label: 'Ativo',
        bg: 'bg-emerald-50 dark:bg-emerald-500/15',
        text: 'text-emerald-700 dark:text-emerald-300',
        dot: 'bg-emerald-500',
      };
    case 'suspended':
      return {
        label: 'Suspenso',
        bg: 'bg-amber-50 dark:bg-amber-500/15',
        text: 'text-amber-700 dark:text-amber-300',
        dot: 'bg-amber-500',
      };
    case 'cancelled':
      return {
        label: 'Cancelado',
        bg: 'bg-rose-50 dark:bg-rose-500/15',
        text: 'text-rose-700 dark:text-rose-300',
        dot: 'bg-rose-500',
      };
    default:
      return {
        label: 'Inativo',
        bg: 'bg-gray-100 dark:bg-white/10',
        text: 'text-gray-600 dark:text-white/65',
        dot: 'bg-gray-400',
      };
  }
}

function technologyLabel(contract: any): string {
  const medium = String(contract.dici_transmission_medium || contract.transmission_medium || '').trim();
  const tech = String(contract.dici_technology || contract.technology || '').trim();
  if (medium && tech) return `${medium} (${tech})`;
  return medium || tech || '';
}

function formatUpdatedAgo(ts?: number): string {
  if (!ts) return 'Sincronizado';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 10) return 'Atualizado agora';
  if (diffSec < 60) return `Atualizado há ${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  return `Atualizado há ${mins} min`;
}

export default function ClientContractsTab({
  clientId,
  client,
  contracts,
  unifyableContracts,
  unifiedEnabled,
  setUnifiedEnabled,
  unifiedSelectedIds,
  setUnifiedSelectedIds,
  unifiedSaving,
  unifiedMessage,
  setUnifiedMessage,
  saveUnifiedBilling,
  signedFlags,
  openingDoc,
  openSignedDocument,
  contractPromises,
  copiedContractId,
  copyContractSummary,
  onReloadContracts,
  onOpenTraffic,
  onOpenMap,
}: Props) {
  const router = useRouter();
  const toast = useToast();

  // Accordion expanded state (default: first active contract or first contract if only 1)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const initializedRef = useRef(false);

  // Live session & stock per contract (lazy loaded when expanded)
  const [sessions, setSessions] = useState<Record<string, PppoeSessionInfo>>({});
  const [loadingSession, setLoadingSession] = useState<Record<string, boolean>>({});
  const [stockByContract, setStockByContract] = useState<Record<string, ContractStockEntry[]>>({});
  const [loadingStock, setLoadingStock] = useState<Record<string, boolean>>({});

  // UI states
  const [showPass, setShowPass] = useState<Record<string, boolean>>({});
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [restartingId, setRestartingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  // Modals
  const [fullSheetContractId, setFullSheetContractId] = useState<string | null>(null);
  const [internalOk, setInternalOk] = useState(false);
  const [statusModal, setStatusModal] = useState<{ contract: any; value: string } | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);
  const [carneContract, setCarneContract] = useState<any | null>(null);

  const [passwordModal, setPasswordModal] = useState<{ contract: any; password: string } | null>(
    null,
  );
  const [passwordSaving, setPasswordSaving] = useState(false);

  const [deleteModal, setDeleteModal] = useState<any | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteInvoices, setDeleteInvoices] = useState<OpenInvoice[] | null>(null);
  const [deleteInvoicesError, setDeleteInvoicesError] = useState('');
  const [deleteSaving, setDeleteSaving] = useState(false);

  useEffect(() => {
    getInternalConfig()
      .then((r) => setInternalOk(!!r.data))
      .catch(() => setInternalOk(false));
  }, []);

  // Initialize default expanded state once contracts load
  useEffect(() => {
    if (contracts.length > 0 && !initializedRef.current) {
      initializedRef.current = true;
      const firstActive = contracts.find((c) => c.status === 'active') || contracts[0];
      if (firstActive) {
        setExpandedIds({ [String(firstActive.id)]: true });
      }
    }
  }, [contracts]);

  // Close actions dropdown on outside click
  useEffect(() => {
    if (!openMenuId) return;
    const onDown = () => setOpenMenuId(null);
    window.addEventListener('click', onDown);
    return () => window.removeEventListener('click', onDown);
  }, [openMenuId]);

  const fetchContractDetails = useCallback(async (contractId: string, force = false) => {
    if (!force && sessions[contractId]) return;

    setLoadingSession((prev) => ({ ...prev, [contractId]: true }));
    getPppoeSession(contractId)
      .then((res) => {
        const d = res.data || {};
        setSessions((prev) => ({
          ...prev,
          [contractId]: {
            online: d.online,
            ip_address: d.ip_address || d.ip || null,
            uptime: d.uptime || null,
            caller_id: d.caller_id || null,
            bound_mac: d.bound_mac || null,
            nas_name: d.nas_name || null,
            interface_name: d.interface_name || d.interface || null,
            fetchedAt: Date.now(),
          },
        }));
      })
      .catch(() => {
        setSessions((prev) => ({
          ...prev,
          [contractId]: { fetchedAt: Date.now() },
        }));
      })
      .finally(() => {
        setLoadingSession((prev) => ({ ...prev, [contractId]: false }));
      });

    if (!stockByContract[contractId] || force) {
      setLoadingStock((prev) => ({ ...prev, [contractId]: true }));
      getContractStock(contractId)
        .then((res) => {
          setStockByContract((prev) => ({
            ...prev,
            [contractId]: Array.isArray(res.data?.installed) ? res.data.installed : [],
          }));
        })
        .catch(() => {
          setStockByContract((prev) => ({ ...prev, [contractId]: [] }));
        })
        .finally(() => {
          setLoadingStock((prev) => ({ ...prev, [contractId]: false }));
        });
    }
  }, [sessions, stockByContract]);

  // Fetch details for any currently expanded contracts
  useEffect(() => {
    Object.entries(expandedIds).forEach(([cid, isOpen]) => {
      if (isOpen && !sessions[cid] && !loadingSession[cid]) {
        void fetchContractDetails(cid);
      }
    });
  }, [expandedIds, sessions, loadingSession, fetchContractDetails]);

  const toggleExpand = (contractId: string) => {
    setExpandedIds((prev) => ({ ...prev, [contractId]: !prev[contractId] }));
  };

  const copyInlineText = async (key: string, text?: string | null) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      toast.error('Não foi possível copiar para a área de transferência.');
    }
  };

  const handleRestartConnection = async (contract: any) => {
    const cid = String(contract.id);
    if (
      !confirm(
        `Reiniciar a conexão PPPoE do contrato #${cid}? A sessão atual será encerrada e o equipamento reconectará automaticamente.`,
      )
    ) {
      return;
    }
    setRestartingId(cid);
    try {
      const { data } = await restartPppoeSession(cid);
      if (data?.success) {
        toast.success(data.message || 'Sessão encerrada. Aguardando reconexão...');
        await fetchContractDetails(cid, true);
        onReloadContracts();
        window.setTimeout(() => {
          void fetchContractDetails(cid, true);
        }, 4000);
      } else {
        toast.error(data?.message || 'Não foi possível reiniciar a conexão.');
      }
    } catch (error) {
      toast.error(apiMessage(error, 'Erro ao reiniciar conexão PPPoE.'));
    } finally {
      setRestartingId(null);
    }
  };

  const handleSyncMikrotik = async (contract: any) => {
    const cid = String(contract.id);
    setSyncingId(cid);
    try {
      await syncContractMikrotik(cid);
      toast.success(`Contrato #${cid} sincronizado com o Mikrotik/RADIUS.`);
      await fetchContractDetails(cid, true);
      onReloadContracts();
    } catch (error) {
      toast.error(apiMessage(error, 'Erro ao sincronizar contrato.'));
    } finally {
      setSyncingId(null);
    }
  };

  const openStatusModal = (contract: any, preselected?: string) => {
    setStatusModal({ contract, value: preselected || contract.status || 'active' });
  };

  const applyStatusChange = async () => {
    if (!statusModal || statusSaving) return;
    const { contract, value } = statusModal;
    if (!value || value === contract.status) {
      setStatusModal(null);
      return;
    }

    const needsCarne =
      value === 'active' &&
      contract.status === 'inactive' &&
      internalOk &&
      (contract.gateway === 'internal' || contract.payment_type === 'carne');

    if (needsCarne) {
      setStatusModal(null);
      setCarneContract(contract);
      return;
    }

    setStatusSaving(true);
    try {
      if (value === 'inactive' && contract.status === 'cancelled') {
        await reactivateContract(contract.id);
      } else {
        const res = await updateContractStatus(String(contract.id), value);
        const warn = res.data?.mikrotikWarning || res.data?.mikrotik_sync_error;
        if (warn) {
          toast.error(`Atenção Mikrotik: ${warn}`);
        } else {
          toast.success(`Status do contrato #${contract.id} atualizado.`);
        }
      }
      setStatusModal(null);
      onReloadContracts();
      void fetchContractDetails(String(contract.id), true);
    } catch (error) {
      toast.error(apiMessage(error, 'Erro ao alterar status do contrato.'));
    } finally {
      setStatusSaving(false);
    }
  };

  const handleSavePassword = async () => {
    if (!passwordModal || passwordSaving) return;
    const nextPass = passwordModal.password.trim();
    if (!nextPass || nextPass.length < 4) {
      toast.error('Informe uma senha PPPoE com pelo menos 4 caracteres.');
      return;
    }
    setPasswordSaving(true);
    try {
      await updatePppoeCredentials(passwordModal.contract.id, { pppoe_password: nextPass });
      toast.success(`Senha PPPoE do contrato #${passwordModal.contract.id} atualizada.`);
      setPasswordModal(null);
      onReloadContracts();
    } catch (error) {
      toast.error(apiMessage(error, 'Erro ao atualizar senha PPPoE.'));
    } finally {
      setPasswordSaving(false);
    }
  };

  const openDeleteModal = (contract: any) => {
    setDeleteModal(contract);
    setDeleteReason('');
    setDeleteInvoices(null);
    setDeleteInvoicesError('');
    getContractOpenInvoices(contract.id)
      .then((r) => setDeleteInvoices(Array.isArray(r.data) ? r.data : []))
      .catch((error) => {
        setDeleteInvoices([]);
        setDeleteInvoicesError(apiMessage(error, 'Não foi possível verificar as faturas.'));
      });
  };

  const confirmDeleteContract = async () => {
    if (!deleteModal || !deleteReason.trim() || deleteSaving) return;
    setDeleteSaving(true);
    try {
      await deleteContract(deleteModal.id, deleteReason.trim());
      toast.success(`Contrato #${deleteModal.id} excluído.`);
      setDeleteModal(null);
      onReloadContracts();
    } catch (error) {
      toast.error(apiMessage(error, 'Erro ao excluir contrato.'));
    } finally {
      setDeleteSaving(false);
    }
  };

  const activeCount = contracts.filter((c) => c.status === 'active').length;

  const resolveCoordsForContract = (c: any): { lat: number; lng: number } | null => {
    const cLat = parseCoord(c.install_address_lat);
    const cLng = parseCoord(c.install_address_lng);
    if (cLat != null && cLng != null) return { lat: cLat, lng: cLng };
    const clLat = parseCoord(client.address_lat ?? client.latitude);
    const clLng = parseCoord(client.address_lng ?? client.longitude);
    if (clLat != null && clLng != null) return { lat: clLat, lng: clLng };
    return null;
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho da aba */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-bold tracking-tight text-gray-900 dark:text-white">
            Contratos do Cliente
          </h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500 dark:text-white/50">
            <IoDocumentTextOutline size={13} />
            <span>
              {activeCount > 0
                ? `${activeCount} contrato${activeCount > 1 ? 's' : ''} ativo${activeCount > 1 ? 's' : ''}`
                : 'Nenhum contrato ativo'}
              {contracts.length > activeCount
                ? ` · ${contracts.length} no total`
                : ''}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => router.push(`/contratos/novo?clientId=${clientId}`)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#111215] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#272930] dark:bg-white dark:text-[#111215] dark:hover:bg-gray-200"
        >
          <IoAddOutline size={15} />
          <span>Novo contrato</span>
        </button>
      </div>

      {/* Cobrança Unificada (quando há 2+ contratos elegíveis) */}
      {unifyableContracts.length >= 2 && (
        <div className="rounded-[20px] border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-gray-900 dark:text-white">
              <input
                type="checkbox"
                checked={unifiedEnabled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setUnifiedEnabled(checked);
                  setUnifiedMessage(null);
                  if (checked && unifiedSelectedIds.length === 0) {
                    setUnifiedSelectedIds(unifyableContracts.map((c: any) => Number(c.id)));
                  }
                }}
                className="h-4 w-4 rounded border-gray-300 accent-[#111215]"
              />
              <span>Unificar cobrança entre contratos</span>
            </label>

            <div className="flex items-center gap-3">
              {unifiedMessage && (
                <span className="text-xs text-gray-500 dark:text-white/60">{unifiedMessage}</span>
              )}
              <button
                type="button"
                disabled={unifiedSaving}
                onClick={saveUnifiedBilling}
                className="rounded-full bg-[#111215] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
              >
                {unifiedSaving ? 'Salvando...' : 'Salvar cobrança unificada'}
              </button>
            </div>
          </div>

          {unifiedEnabled && (
            <div className="mt-3 space-y-2.5 border-t border-black/[0.05] pt-3 dark:border-white/[0.06]">
              <p className="text-xs text-gray-500 dark:text-white/55">
                O contrato mais antigo do grupo é o principal (vencimento, portador e forma de
                cobrança). Os demais entram na fatura única.
              </p>
              <select
                multiple
                size={Math.min(Math.max(unifyableContracts.length, 2), 6)}
                className="w-full rounded-xl border border-black/[0.08] bg-[#F9FAFB] px-3 py-2 text-xs text-gray-800 dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
                value={unifiedSelectedIds.map(String)}
                onChange={(e) => {
                  const selected = Array.from(e.target.selectedOptions).map((opt) =>
                    Number(opt.value),
                  );
                  setUnifiedSelectedIds(selected);
                }}
              >
                {unifyableContracts.map((c: any) => (
                  <option key={c.id} value={c.id}>
                    Contrato #{c.id} — {c.plan_name || 'Plano'} — {fmtCurrency(+c.price || 0)} —
                    cadastro {formatDateShort(c.created_at)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Lista vazia */}
      {contracts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[20px] border border-dashed border-black/10 bg-white py-14 text-center dark:border-white/10 dark:bg-[#15171C]">
          <IoGitNetworkOutline size={28} className="mb-2 text-gray-300 dark:text-white/20" />
          <p className="text-sm font-semibold text-gray-700 dark:text-white/80">
            Nenhum contrato cadastrado
          </p>
          <p className="mt-1 text-xs text-gray-400 dark:text-white/45">
            Clique em &ldquo;Novo contrato&rdquo; para vincular um plano a este cliente.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {contracts.map((c: any) => {
            const cid = String(c.id);
            const isExpanded = !!expandedIds[cid];
            const session = sessions[cid];
            const isOnline = session?.online ?? !!c.is_online;
            const statusMeta = statusPillMeta(c.status);
            const tech = technologyLabel(c);
            const copied = copiedContractId === c.id;
            const addr = formatContractInstallAddress(c);
            const streetLine = addr.street
              ? `${addr.street}${addr.number ? `, ${addr.number}` : ''}`
              : client.address_street
                ? `${client.address_street}${client.address_number ? `, ${client.address_number}` : ''}`
                : addr.freeText || '—';
            const complement = addr.complement || client.address_complement || '—';
            const neighborhood = addr.neighborhood || client.address_neighborhood || '—';
            const cityUf =
              [addr.city || client.address_city, addr.state || client.address_state]
                .filter(Boolean)
                .join(' - ') || '—';
            const coords = resolveCoordsForContract(c);

            const installedList = stockByContract[cid] || [];
            const primaryEquip = installedList[0] || null;
            const isChild =
              c.unified_billing_parent_id != null && c.unified_billing_parent_id !== '';
            const isParent =
              !isChild &&
              contracts.some(
                (other: any) => Number(other.unified_billing_parent_id) === Number(c.id),
              );
            const promise = contractPromises[cid];
            const signed = signedFlags[cid];

            const renderActionsMenu = (compact = false) => (
              <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setOpenMenuId((prev) => (prev === cid ? null : cid))}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-black/[0.08] bg-white font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08] ${
                    compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-xs'
                  }`}
                >
                  <IoSettingsOutline size={compact ? 13 : 14} />
                  <span>Ações do Contrato</span>
                  <IoChevronDownOutline size={compact ? 12 : 13} />
                </button>

                {openMenuId === cid && (
                  <div className="absolute right-0 top-full z-40 mt-1.5 w-56 rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-[#1B1D24]">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        setFullSheetContractId(cid);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                    >
                      <IoOpenOutline size={14} />
                      <span>Abrir ficha completa</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        openStatusModal(c);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                    >
                      <IoCreateOutline size={14} />
                      <span>Alterar status</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        setPasswordModal({ contract: c, password: c.pppoe_password || '' });
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                    >
                      <IoKeyOutline size={14} />
                      <span>Alterar senha PPPoE</span>
                    </button>

                    <button
                      type="button"
                      disabled={syncingId === cid}
                      onClick={() => {
                        setOpenMenuId(null);
                        void handleSyncMikrotik(c);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#F5F6F8] disabled:opacity-50 dark:text-white/85 dark:hover:bg-white/[0.06]"
                    >
                      <IoSyncOutline
                        size={14}
                        className={syncingId === cid ? 'animate-spin' : ''}
                      />
                      <span>Sincronizar Mikrotik</span>
                    </button>

                    {signed && (
                      <>
                        <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
                        <button
                          type="button"
                          disabled={openingDoc !== ''}
                          onClick={() => {
                            setOpenMenuId(null);
                            openSignedDocument(c.id, 'contrato');
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#F5F6F8] disabled:opacity-50 dark:text-white/85 dark:hover:bg-white/[0.06]"
                        >
                          <IoDocumentTextOutline size={14} />
                          <span>Ver contrato assinado</span>
                        </button>
                        {signed.comodato && (
                          <button
                            type="button"
                            disabled={openingDoc !== ''}
                            onClick={() => {
                              setOpenMenuId(null);
                              openSignedDocument(c.id, 'comodato');
                            }}
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#F5F6F8] disabled:opacity-50 dark:text-white/85 dark:hover:bg-white/[0.06]"
                          >
                            <IoDocumentTextOutline size={14} />
                            <span>Ver comodato assinado</span>
                          </button>
                        )}
                      </>
                    )}

                    <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        openDeleteModal(c);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                    >
                      <IoTrashOutline size={14} />
                      <span>Excluir contrato</span>
                    </button>
                  </div>
                )}
              </div>
            );

            // =================================================================
            // MODO COLAPSADO (leitura rápida + ações rápidas)
            // =================================================================
            if (!isExpanded) {
              return (
                <div
                  key={c.id}
                  onClick={() => toggleExpand(cid)}
                  className="cursor-pointer rounded-[20px] border border-black/[0.06] bg-white px-5 py-3.5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] transition-all hover:border-black/[0.12] dark:border-white/[0.08] dark:bg-[#15171C] dark:hover:border-white/[0.16]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 lg:flex-nowrap">
                    {/* Identificação + badges */}
                    <div className="flex min-w-0 shrink-0 items-center gap-2.5">
                      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-[#F5F6F8] text-gray-800 dark:bg-white/[0.06] dark:text-white">
                        <IoGitNetworkOutline size={18} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFullSheetContractId(cid);
                            }}
                            title="Abrir ficha completa do contrato"
                            className="whitespace-nowrap text-[13.5px] font-bold text-gray-900 transition-colors hover:text-primary-ink hover:underline dark:text-white dark:hover:text-primary-ink"
                          >
                            Contrato #{c.id}
                          </button>
                          <span
                            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${statusMeta.bg} ${statusMeta.text}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                            {statusMeta.label}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                              isOnline
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'bg-gray-100 text-gray-500 dark:bg-white/[0.07] dark:text-white/55'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isOnline ? 'bg-emerald-500' : 'bg-gray-400'
                              }`}
                            />
                            {isOnline ? 'Online' : 'Offline'}
                          </span>
                        </div>
                        <p className="mt-0.5 max-w-[220px] truncate text-[11.5px] text-gray-500 dark:text-white/50">
                          {c.plan_name || 'Sem plano'}
                          {tech ? ` — ${tech}` : ''}
                        </p>
                      </div>
                    </div>

                    {/* Métricas rápidas em linha única (telas largas 2xl) */}
                    <div className="hidden min-w-0 flex-1 items-center justify-center gap-3.5 border-l border-black/[0.06] pl-3.5 dark:border-white/[0.08] 2xl:flex">
                      <div className="shrink-0">
                        <div className="flex items-center gap-1 text-[10px] font-medium text-gray-400 dark:text-white/45">
                          <IoCashOutline size={11} />
                          <span>Valor</span>
                        </div>
                        <div className="mt-0.5 whitespace-nowrap text-xs font-bold tabular-nums text-gray-900 dark:text-white">
                          {fmtCurrency(+c.price || 0)}
                        </div>
                      </div>

                      <div className="shrink-0 border-l border-black/[0.06] pl-3.5 dark:border-white/[0.08]">
                        <div className="flex items-center gap-1 text-[10px] font-medium text-gray-400 dark:text-white/45">
                          <IoCalendarOutline size={11} />
                          <span>Vencimento</span>
                        </div>
                        <div className="mt-0.5 whitespace-nowrap text-xs font-bold text-gray-900 dark:text-white">
                          Dia {c.due_day}
                        </div>
                      </div>

                      <div className="min-w-0 border-l border-black/[0.06] pl-3.5 dark:border-white/[0.08]">
                        <div className="flex items-center gap-1 text-[10px] font-medium text-gray-400 dark:text-white/45">
                          <IoPersonOutline size={11} />
                          <span>PPPoE</span>
                        </div>
                        <div className="mt-0.5 max-w-[115px] truncate font-mono text-xs font-semibold text-gray-900 dark:text-white">
                          {c.pppoe_username || '—'}
                        </div>
                      </div>

                      <div className="min-w-0 border-l border-black/[0.06] pl-3.5 dark:border-white/[0.08]">
                        <div className="flex items-center gap-1 text-[10px] font-medium text-gray-400 dark:text-white/45">
                          <IoLocationOutline size={11} />
                          <span>Instalação</span>
                        </div>
                        <div className="mt-0.5 max-w-[140px] truncate text-xs font-semibold text-gray-900 dark:text-white">
                          {cityUf}
                        </div>
                      </div>
                    </div>

                    {/* Ações rápidas + botão Expandir sempre alinhados à direita */}
                    <div
                      className="ml-auto flex shrink-0 items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={restartingId === cid}
                        onClick={() => void handleRestartConnection(c)}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
                      >
                        {restartingId === cid ? (
                          <IoSyncOutline size={13} className="animate-spin" />
                        ) : (
                          <IoFlashOutline size={13} />
                        )}
                        <span>Reiniciar Conexão</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => copyContractSummary(e, c)}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
                      >
                        {copied ? (
                          <IoCheckmarkOutline size={13} className="text-emerald-600" />
                        ) : (
                          <IoCopyOutline size={13} />
                        )}
                        <span>{copied ? 'Copiado' : 'Copiar resumo'}</span>
                      </button>

                      {renderActionsMenu(true)}

                      <button
                        type="button"
                        onClick={() => setFullSheetContractId(cid)}
                        title="Abrir ficha completa do contrato"
                        aria-label={`Abrir ficha completa do contrato #${c.id}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-gray-700 transition-colors hover:border-[#111215] hover:bg-[#111215] hover:text-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:border-white dark:hover:bg-white dark:hover:text-[#111215]"
                      >
                        <IoOpenOutline size={14} />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleExpand(cid)}
                        className="ml-1 flex shrink-0 flex-col items-center gap-0.5 text-gray-500 transition-colors hover:text-gray-900 dark:text-white/50 dark:hover:text-white"
                        title="Expandir detalhes do contrato"
                      >
                        <span className="flex h-7 w-7 items-center justify-center rounded-full border border-black/[0.08] bg-[#F9FAFB] dark:border-white/10 dark:bg-white/[0.05]">
                          <IoChevronDownOutline size={14} />
                        </span>
                        <span className="text-[10px] font-medium leading-none">Expandir</span>
                      </button>
                    </div>
                  </div>

                  {/* Resumo compacto em telas menores que 2xl */}
                  <div className="mt-3 grid grid-cols-2 gap-3 border-t border-black/[0.05] pt-3 sm:grid-cols-4 2xl:hidden dark:border-white/[0.06]">
                    <div>
                      <span className="text-[10px] text-gray-400">Valor</span>
                      <div className="text-xs font-bold tabular-nums text-gray-900 dark:text-white">
                        {fmtCurrency(+c.price || 0)} / mês
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-400">Vencimento</span>
                      <div className="text-xs font-bold text-gray-900 dark:text-white">
                        Dia {c.due_day}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-400">PPPoE</span>
                      <div className="truncate font-mono text-xs font-semibold text-gray-900 dark:text-white">
                        {c.pppoe_username || '—'}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-400">Instalação</span>
                      <div className="truncate text-xs font-semibold text-gray-900 dark:text-white">
                        {cityUf}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            // =================================================================
            // MODO EXPANDIDO (Ficha completa em 4 colunas + rodapé)
            // =================================================================
            return (
              <div
                key={c.id}
                className="overflow-visible rounded-[20px] border border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]"
              >
                {/* Header do Card Expandido */}
                <div
                  onClick={() => toggleExpand(cid)}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-[#F5F6F8] text-gray-800 dark:bg-white/[0.06] dark:text-white">
                      <IoGitNetworkOutline size={19} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFullSheetContractId(cid);
                          }}
                          title="Abrir ficha completa do contrato"
                          className="text-[15px] font-bold text-gray-900 transition-colors hover:text-primary-ink hover:underline dark:text-white dark:hover:text-primary-ink"
                        >
                          Contrato #{c.id}
                        </button>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.bg} ${statusMeta.text}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                          {statusMeta.label}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            isOnline
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'bg-gray-100 text-gray-500 dark:bg-white/[0.07] dark:text-white/55'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isOnline ? 'bg-emerald-500' : 'bg-gray-400'
                            }`}
                          />
                          {isOnline ? 'Online (PPPoE)' : 'Offline'}
                        </span>
                        {isParent && (
                          <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
                            Principal unificado
                          </span>
                        )}
                        {isChild && (
                          <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
                            Unificado no #{c.unified_billing_parent_id}
                          </span>
                        )}
                        {isSkipAutoBilling(c) && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-white/70">
                            Não cobra / Não suspende
                          </span>
                        )}
                        {promise && <PaymentPromiseBadge promisedDate={promise.promised_date} />}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-white/50">
                        Plano: {c.plan_name || 'Sem plano'}
                        {tech ? ` — ${tech}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Ações no Header */}
                  <div
                    className="flex flex-wrap items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={(e) => copyContractSummary(e, c)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
                    >
                      {copied ? (
                        <IoCheckmarkOutline size={13} className="text-emerald-600" />
                      ) : (
                        <IoCopyOutline size={13} />
                      )}
                      <span>{copied ? 'Copiado' : 'Copiar resumo'}</span>
                    </button>

                    {renderActionsMenu()}

                    <button
                      type="button"
                      onClick={() => setFullSheetContractId(cid)}
                      title="Abrir ficha completa do contrato"
                      aria-label={`Abrir ficha completa do contrato #${c.id}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-gray-700 transition-colors hover:border-[#111215] hover:bg-[#111215] hover:text-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:border-white dark:hover:bg-white dark:hover:text-[#111215]"
                    >
                      <IoOpenOutline size={14} />
                    </button>

                    {c.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => openStatusModal(c, 'cancelled')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-100 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/20"
                      >
                        <IoBanOutline size={13} />
                        <span>Cancelar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleExpand(cid)}
                      className="ml-1 flex flex-col items-center gap-0.5 text-gray-500 transition-colors hover:text-gray-900 dark:text-white/50 dark:hover:text-white"
                      title="Recolher contrato"
                    >
                      <span className="flex h-7 w-7 items-center justify-center rounded-full border border-black/[0.08] bg-[#F9FAFB] dark:border-white/10 dark:bg-white/[0.05]">
                        <IoChevronUpOutline size={14} />
                      </span>
                      <span className="text-[10px] font-medium leading-none">Recolher</span>
                    </button>
                  </div>
                </div>

                {/* Corpo 4 Colunas */}
                <div className="grid grid-cols-1 gap-6 px-6 py-5 md:grid-cols-2 xl:grid-cols-4">
                  {/* Coluna 1: Detalhes do Plano */}
                  <div className="space-y-3.5">
                    <h3 className="text-xs font-bold text-gray-900 dark:text-white">
                      Detalhes do Plano
                    </h3>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Plano Contratado
                      </div>
                      <div className="mt-0.5 text-[13px] font-semibold text-gray-900 dark:text-white">
                        {c.plan_name || '—'}
                        {tech ? ` (${tech})` : ''}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Mensalidade
                      </div>
                      <div className="mt-0.5 text-[13px] font-semibold tabular-nums text-gray-900 dark:text-white">
                        {fmtCurrency(+c.price || 0)} / mês
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Vencimento
                      </div>
                      <div className="mt-0.5 text-[13px] font-medium text-gray-800 dark:text-white/85">
                        Dia {c.due_day} (Todo mês)
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Data de Adesão
                      </div>
                      <div className="mt-0.5 text-[13px] font-medium tabular-nums text-gray-800 dark:text-white/85">
                        {formatDateShort(c.created_at)}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        POP / NAS
                      </div>
                      <div className="mt-0.5 text-[13px] font-medium text-gray-800 dark:text-white/85">
                        {c.nas_name || session?.nas_name || c.pop_name || '—'}
                      </div>
                    </div>
                  </div>

                  {/* Coluna 2: Conexão & Credenciais */}
                  <div className="space-y-3.5">
                    <h3 className="text-xs font-bold text-gray-900 dark:text-white">
                      Conexão &amp; Credenciais
                    </h3>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Usuário PPPoE
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[13px] font-semibold text-gray-900 dark:text-white">
                          {c.pppoe_username || '—'}
                        </span>
                        {c.pppoe_username && (
                          <button
                            type="button"
                            onClick={() => void copyInlineText(`user-${cid}`, c.pppoe_username)}
                            className="flex-shrink-0 text-gray-400 transition-colors hover:text-gray-800 dark:hover:text-white"
                            title="Copiar usuário PPPoE"
                          >
                            {copiedField === `user-${cid}` ? (
                              <IoCheckmarkOutline size={14} className="text-emerald-600" />
                            ) : (
                              <IoCopyOutline size={14} />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Senha PPPoE
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[13px] font-semibold text-gray-900 dark:text-white">
                          {c.pppoe_password
                            ? showPass[cid]
                              ? c.pppoe_password
                              : '••••••••'
                            : '—'}
                        </span>
                        {c.pppoe_password && (
                          <div className="flex flex-shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setShowPass((prev) => ({ ...prev, [cid]: !prev[cid] }))
                              }
                              className="text-gray-400 transition-colors hover:text-gray-800 dark:hover:text-white"
                              title={showPass[cid] ? 'Ocultar senha' : 'Mostrar senha'}
                            >
                              {showPass[cid] ? (
                                <IoEyeOffOutline size={14} />
                              ) : (
                                <IoEyeOutline size={14} />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void copyInlineText(`pass-${cid}`, c.pppoe_password)}
                              className="text-gray-400 transition-colors hover:text-gray-800 dark:hover:text-white"
                              title="Copiar senha PPPoE"
                            >
                              {copiedField === `pass-${cid}` ? (
                                <IoCheckmarkOutline size={14} className="text-emerald-600" />
                              ) : (
                                <IoCopyOutline size={14} />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Endereço IP
                      </div>
                      <div className="mt-0.5 font-mono text-[13px] font-medium text-gray-800 dark:text-white/85">
                        {loadingSession[cid] && !session ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-gray-400">
                            <IoSyncOutline size={12} className="animate-spin" />
                            Consultando...
                          </span>
                        ) : (
                          session?.ip_address || c.ip_address || '—'
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Uptime
                      </div>
                      <div className="mt-0.5 text-[13px] font-medium text-gray-800 dark:text-white/85">
                        {session?.uptime || (isOnline ? 'Conectado' : 'Offline')}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        MAC / Interface
                      </div>
                      <div className="mt-0.5 truncate font-mono text-xs font-medium text-gray-800 dark:text-white/85">
                        {session?.caller_id || session?.bound_mac || c.mac_address || '—'}
                      </div>
                    </div>
                  </div>

                  {/* Coluna 3: Endereço de Instalação */}
                  <div className="space-y-3.5">
                    <h3 className="text-xs font-bold text-gray-900 dark:text-white">
                      Endereço de Instalação
                    </h3>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Endereço
                      </div>
                      <div className="mt-0.5 text-[13px] font-medium text-gray-900 dark:text-white">
                        {streetLine}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Complemento
                      </div>
                      <div className="mt-0.5 text-[13px] font-medium text-gray-800 dark:text-white/85">
                        {complement}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Bairro
                      </div>
                      <div className="mt-0.5 text-[13px] font-medium text-gray-800 dark:text-white/85">
                        {neighborhood}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Cidade / UF
                      </div>
                      <div className="mt-0.5 text-[13px] font-medium text-gray-800 dark:text-white/85">
                        {cityUf}
                      </div>
                    </div>

                    {coords && (
                      <div className="pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenMap({
                              lat: coords.lat,
                              lng: coords.lng,
                              label: `Contrato #${c.id} — ${client.name || ''}`,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
                        >
                          <IoMapOutline size={13} />
                          <span>Ver no mapa</span>
                          <IoOpenOutline size={12} />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Coluna 4: Equipamento & Ações Rápidas */}
                  <div className="space-y-3.5">
                    <h3 className="text-xs font-bold text-gray-900 dark:text-white">
                      Equipamento &amp; Ações Rápidas
                    </h3>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Equipamento Instalado
                      </div>
                      <div className="mt-0.5 text-[13px] font-semibold text-gray-900 dark:text-white">
                        {loadingStock[cid] && !stockByContract[cid] ? (
                          <span className="text-xs font-normal text-gray-400">Carregando...</span>
                        ) : primaryEquip ? (
                          primaryEquip.product.name
                        ) : (
                          <span className="font-normal text-gray-400 dark:text-white/40">
                            Nenhum vinculado
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Serial Number
                      </div>
                      <div className="mt-0.5 font-mono text-[13px] font-medium text-gray-800 dark:text-white/85">
                        {primaryEquip?.item.serial_number ||
                          primaryEquip?.item.tombamento_code ||
                          '—'}
                      </div>
                    </div>

                    <div className="pt-1">
                      <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                        Ações Rápidas
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={restartingId === cid}
                          onClick={() => void handleRestartConnection(c)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-2.5 py-2 text-[11px] font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
                        >
                          {restartingId === cid ? (
                            <IoSyncOutline size={13} className="animate-spin" />
                          ) : (
                            <IoFlashOutline size={13} />
                          )}
                          <span className="truncate">Reiniciar Conexão</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setPasswordModal({ contract: c, password: c.pppoe_password || '' })
                          }
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-2.5 py-2 text-[11px] font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
                        >
                          <IoKeyOutline size={13} />
                          <span className="truncate">Alterar Senha</span>
                        </button>

                        <button
                          type="button"
                          disabled={loadingSession[cid]}
                          onClick={() => void fetchContractDetails(cid, true)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-2.5 py-2 text-[11px] font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
                        >
                          <IoPulseOutline
                            size={13}
                            className={loadingSession[cid] ? 'animate-pulse' : ''}
                          />
                          <span className="truncate">Testar Sessão</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openStatusModal(c)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-2.5 py-2 text-[11px] font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
                        >
                          <IoCreateOutline size={13} />
                          <span className="truncate">Alterar Status</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Rodapé do Card Expandido */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-[20px] border-t border-black/[0.06] bg-[#FAFBFD] px-6 py-3 text-xs dark:border-white/[0.08] dark:bg-white/[0.02]">
                  <span className="text-gray-500 dark:text-white/45">
                    {isOnline ? 'Conexão ativa via PPPoE' : 'Sem sessão PPPoE ativa'} •{' '}
                    {formatUpdatedAgo(session?.fetchedAt)}
                  </span>

                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setFullSheetContractId(cid)}
                      className="inline-flex items-center gap-1 font-medium text-gray-500 transition-colors hover:text-gray-900 dark:text-white/55 dark:hover:text-white"
                    >
                      <span>Abrir ficha completa</span>
                      <IoOpenOutline size={12} />
                    </button>

                    <button
                      type="button"
                      onClick={onOpenTraffic}
                      className="inline-flex items-center gap-1.5 font-semibold text-gray-900 transition-colors hover:text-primary-ink dark:text-white"
                    >
                      <span>Histórico de tráfego e consumo do contrato</span>
                      <IoArrowForwardOutline size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Alterar Status */}
      {statusModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !statusSaving) setStatusModal(null);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-black/10 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                Alterar Status do Contrato
              </h3>
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className="text-gray-400 hover:text-gray-700 dark:hover:text-white"
              >
                <IoCloseOutline size={18} />
              </button>
            </div>
            <p className="mt-1 text-xs text-gray-500 dark:text-white/50">
              Contrato #{statusModal.contract.id}
              {statusModal.contract.plan_name ? ` — ${statusModal.contract.plan_name}` : ''}
            </p>

            <div className="mt-4 space-y-2">
              {STATUS_OPTIONS.map((opt) => (
                <label
                  key={opt.value}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                    statusModal.value === opt.value
                      ? 'border-[#111215] bg-[#F5F6F8] text-gray-900 dark:border-white dark:bg-white/[0.08] dark:text-white'
                      : 'border-black/[0.08] text-gray-600 hover:bg-[#F9FAFB] dark:border-white/10 dark:text-white/70'
                  }`}
                >
                  <input
                    type="radio"
                    name="contract-status-modal"
                    value={opt.value}
                    checked={statusModal.value === opt.value}
                    onChange={() => setStatusModal({ ...statusModal, value: opt.value })}
                    className="accent-[#111215]"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={statusSaving}
                onClick={() => setStatusModal(null)}
                className="rounded-xl border border-black/[0.08] px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-[#F5F6F8] dark:border-white/10 dark:text-white/80"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={statusSaving}
                onClick={() => void applyStatusChange()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111215] px-4 py-2 text-xs font-semibold text-white hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
              >
                {statusSaving && <IoSyncOutline size={13} className="animate-spin" />}
                <span>Salvar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Alterar Senha PPPoE */}
      {passwordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !passwordSaving) setPasswordModal(null);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-black/10 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                Alterar Senha PPPoE
              </h3>
              <button
                type="button"
                onClick={() => setPasswordModal(null)}
                className="text-gray-400 hover:text-gray-700 dark:hover:text-white"
              >
                <IoCloseOutline size={18} />
              </button>
            </div>
            <p className="mt-1 text-xs text-gray-500 dark:text-white/50">
              Contrato #{passwordModal.contract.id} · Usuário:{' '}
              <span className="font-mono font-semibold text-gray-800 dark:text-white/80">
                {passwordModal.contract.pppoe_username || '—'}
              </span>
            </p>

            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold text-gray-700 dark:text-white/80">
                Nova senha PPPoE
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={passwordModal.password}
                  onChange={(e) =>
                    setPasswordModal({ ...passwordModal, password: e.target.value })
                  }
                  placeholder="Digite ou gere uma senha..."
                  className="w-full rounded-xl border border-black/[0.08] bg-[#F9FAFB] px-3 py-2 font-mono text-xs text-gray-900 focus:border-[#111215] focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    setPasswordModal({
                      ...passwordModal,
                      password: generateAlphanumericPassword(6),
                    })
                  }
                  className="inline-flex flex-shrink-0 items-center gap-1 rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.05] dark:text-white/85"
                  title="Gerar senha aleatória de 6 dígitos"
                >
                  <IoShuffleOutline size={14} />
                  <span>Gerar</span>
                </button>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={passwordSaving}
                onClick={() => setPasswordModal(null)}
                className="rounded-xl border border-black/[0.08] px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-[#F5F6F8] dark:border-white/10 dark:text-white/80"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={passwordSaving}
                onClick={() => void handleSavePassword()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111215] px-4 py-2 text-xs font-semibold text-white hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
              >
                {passwordSaving && <IoSyncOutline size={13} className="animate-spin" />}
                <span>Atualizar Senha</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Excluir Contrato */}
      {deleteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteSaving) setDeleteModal(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">Excluir Contrato</h3>
              <button
                type="button"
                onClick={() => setDeleteModal(null)}
                className="text-gray-400 hover:text-gray-700 dark:hover:text-white"
              >
                <IoCloseOutline size={18} />
              </button>
            </div>
            <p className="mt-1 text-xs text-gray-500 dark:text-white/50">
              Contrato #{deleteModal.id}
              {deleteModal.plan_name ? ` — ${deleteModal.plan_name}` : ''}
            </p>

            {deleteInvoices === null && (
              <p className="mt-4 flex items-center gap-2 text-xs text-gray-500">
                <IoSyncOutline size={14} className="animate-spin" />
                Verificando faturas em aberto...
              </p>
            )}

            {deleteInvoicesError && (
              <p className="mt-4 text-xs text-rose-600">{deleteInvoicesError}</p>
            )}

            {(deleteInvoices?.length || 0) > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-rose-600">
                  Este contrato possui faturas em aberto.
                </p>
                <ul className="mt-2 max-h-44 space-y-1 overflow-auto text-xs">
                  {deleteInvoices?.map((inv) => (
                    <li
                      key={inv.id}
                      className="flex items-center justify-between rounded-lg border border-black/[0.08] px-2.5 py-1.5 dark:border-white/10"
                    >
                      <span>
                        Fatura #{inv.id}
                        {inv.due_date ? ` — venc. ${formatDue(inv.due_date)}` : ''}
                        {inv.status ? ` — ${INVOICE_STATUS[inv.status] || inv.status}` : ''}
                      </span>
                      <span className="font-semibold">{fmtCurrency(inv.total)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] text-gray-500">
                  Quite ou cancele essas faturas antes de excluir o contrato.
                </p>
              </div>
            )}

            {deleteInvoices !== null &&
              deleteInvoices.length === 0 &&
              !deleteInvoicesError &&
              (deleteModal.status === 'active' || deleteModal.status === 'suspended') && (
                <p className="mt-4 text-xs text-gray-600 dark:text-white/70">
                  Cancele o contrato antes de excluir. O PPPoE precisa ser encerrado antes de apagar
                  o cadastro.
                </p>
              )}

            {deleteInvoices !== null &&
              deleteInvoices.length === 0 &&
              !deleteInvoicesError &&
              deleteModal.status !== 'active' &&
              deleteModal.status !== 'suspended' && (
                <>
                  <p className="mt-4 text-xs text-gray-600 dark:text-white/70">
                    O contrato será removido permanentemente. Esta ação não pode ser desfeita.
                  </p>
                  <label className="mt-3 block text-xs font-semibold text-gray-700 dark:text-white/80">
                    Motivo da exclusão *
                    <textarea
                      value={deleteReason}
                      onChange={(e) => setDeleteReason(e.target.value)}
                      rows={3}
                      className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-[#F9FAFB] px-3 py-2 text-xs text-gray-900 focus:border-[#111215] focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
                    />
                  </label>
                </>
              )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleteSaving}
                onClick={() => setDeleteModal(null)}
                className="rounded-xl border border-black/[0.08] px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-[#F5F6F8] dark:border-white/10 dark:text-white/80"
              >
                Fechar
              </button>
              {deleteInvoices !== null &&
                deleteInvoices.length === 0 &&
                !deleteInvoicesError &&
                deleteModal.status !== 'active' &&
                deleteModal.status !== 'suspended' && (
                  <button
                    type="button"
                    disabled={deleteSaving || !deleteReason.trim()}
                    onClick={() => void confirmDeleteContract()}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {deleteSaving ? 'Excluindo...' : 'Excluir Contrato'}
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Carnê (quando ativa contrato inativo com gateway interno) */}
      {carneContract && (
        <CarneModal
          open={!!carneContract}
          onClose={() => setCarneContract(null)}
          contractId={carneContract.id}
          clientId={clientId}
          clientName={client.name || ''}
          planName={carneContract.plan_name}
          mode="activate"
          onSuccess={() => {
            setCarneContract(null);
            onReloadContracts();
          }}
        />
      )}

      {/* Slide-over em tela cheia da ficha completa do contrato */}
      <ContractFullSheet
        open={!!fullSheetContractId}
        clientId={clientId}
        contractId={fullSheetContractId}
        onClose={() => setFullSheetContractId(null)}
        onChanged={onReloadContracts}
      />
    </div>
  );
}
