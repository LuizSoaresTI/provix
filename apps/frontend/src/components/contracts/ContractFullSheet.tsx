'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IoArrowBackOutline,
  IoBanOutline,
  IoCreateOutline,
  IoCubeOutline,
  IoDocumentTextOutline,
  IoGitNetworkOutline,
  IoLocationOutline,
  IoSettingsOutline,
  IoSyncOutline,
  IoWarningOutline,
} from 'react-icons/io5';
import {
  getPppoeSession,
  reactivateContract,
  syncContractMikrotik,
  updateContract,
  updateContractStatus,
} from '@/lib/isp-api';
import { getPlanTemplate, openContractPreview } from '@/lib/contract-templates-api';
import { extractComodatoApiMessage, openComodatoPreview } from '@/lib/comodato-api';
import { getContractStock } from '@/lib/stock-api';
import { formatDateBr } from '@/lib/format-date';
import api, { getInternalConfig, getPaymentPromisesByContract } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { hasModulePermission } from '@/lib/permissions';
import { formatContractInstallAddress } from '@/lib/contract-install-address';
import { fmtCurrency, initials } from '@/lib/dashboard-utils';
import { formatCpfCnpj } from '@/lib/portal-utils';
import ContractTechnicalTab from '@/components/contracts/ContractTechnicalTab';
import ContractStockTab from '@/components/contracts/ContractStockTab';
import ContractDeviceFields from '@/components/contracts/ContractDeviceFields';
import ContractDiciFields from '@/components/contracts/ContractDiciFields';
import ContractGatewayFields from '@/components/contracts/ContractGatewayFields';
import ContractPortalPassword from '@/components/contracts/ContractPortalPassword';
import ContractGrupoFiscalField from '@/components/contracts/ContractGrupoFiscalField';
import ContractPppoeCredentials from '@/components/contracts/ContractPppoeCredentials';
import ContractSignatureCard from '@/components/contracts/ContractSignatureCard';
import ChangePlanModal, {
  ChangePlanButton,
  contractAllowsPlanChange,
} from '@/components/contracts/ChangePlanModal';
import EditContractModal from '@/components/contracts/EditContractModal';
import { CarneModal } from '@/components/clients/CarneModal';
import PaymentPromiseBadge from '@/components/clients/PaymentPromiseBadge';

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  boleto: 'Boleto',
  carne: 'Carnê',
};

function formatDoc(value?: string | null): string {
  if (!value) return '—';
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11 || digits.length === 14) return formatCpfCnpj(digits);
  return value;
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

type ContractFullViewProps = {
  clientId: string;
  contractId: string;
  onClose: () => void;
  onChanged?: () => void;
  isDrawer?: boolean;
};

export function ContractFullView({
  clientId,
  contractId,
  onClose,
  onChanged,
  isDrawer = false,
}: ContractFullViewProps) {
  const { permissions } = useAuth();
  const canViewStock = hasModulePermission(permissions, 'stock', 'view');

  const [contract, setContract] = useState<any>(null);
  const [loadingContract, setLoadingContract] = useState(true);
  const [tab, setTab] = useState<'servico' | 'equipamentos' | 'tecnico'>('servico');
  const [generating, setGenerating] = useState(false);
  const [generatingComodato, setGeneratingComodato] = useState(false);
  const [contractModal, setContractModal] = useState(false);
  const [hasPlanTemplate, setHasPlanTemplate] = useState<boolean | null>(null);
  const [hasActiveComodatoEquipment, setHasActiveComodatoEquipment] = useState<boolean | null>(null);
  const [suspendModal, setSuspendModal] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [reactivateLoading, setReactivateLoading] = useState(false);
  const [carneModal, setCarneModal] = useState(false);
  const [changePlanModal, setChangePlanModal] = useState(false);
  const [editContractModal, setEditContractModal] = useState(false);
  const [internalOk, setInternalOk] = useState(false);
  const [activePromise, setActivePromise] = useState<{ promised_date: string } | null>(null);
  const [clearingMac, setClearingMac] = useState(false);

  const load = useCallback(() => {
    if (!contractId) return;
    api
      .get(`/isp/contracts/${contractId}`)
      .then((r) => {
        setContract(r.data);
        setLoadingContract(false);
      })
      .catch(() => setLoadingContract(false));

    getPaymentPromisesByContract(contractId)
      .then((r) => {
        const list = Array.isArray(r.data) ? r.data : [];
        const active = list.find((p: { status: string }) => p.status === 'active');
        setActivePromise(active ? { promised_date: active.promised_date } : null);
      })
      .catch(() => setActivePromise(null));
  }, [contractId]);

  const notifyChanged = useCallback(() => {
    load();
    onChanged?.();
  }, [load, onChanged]);

  const syncMacFromMikrotik = useCallback(() => {
    if (!contractId) return;
    getPppoeSession(contractId)
      .then((r) => {
        if (r.data?.online && r.data?.caller_id) {
          api
            .get(`/isp/contracts/${contractId}`)
            .then((cr) => setContract(cr.data))
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [contractId]);

  useEffect(() => {
    setLoadingContract(true);
    setTab('servico');
    load();
    syncMacFromMikrotik();
  }, [contractId, load, syncMacFromMikrotik]);

  useEffect(() => {
    getInternalConfig()
      .then((r) => setInternalOk(!!r.data))
      .catch(() => setInternalOk(false));
  }, []);

  useEffect(() => {
    if (!contract?.service_plan_id) return;
    getPlanTemplate(contract.service_plan_id)
      .then((r) => setHasPlanTemplate(!!r.data.contract_template))
      .catch(() => setHasPlanTemplate(false));
  }, [contract?.service_plan_id]);

  useEffect(() => {
    if (!contractId) return;
    getContractStock(contractId)
      .then((r) => setHasActiveComodatoEquipment((r.data.installed?.length ?? 0) > 0))
      .catch(() => setHasActiveComodatoEquipment(false));
  }, [contractId]);

  const shouldShowCarneOnActivate = () => {
    if (!contract || contract.status !== 'inactive') return false;
    if (!internalOk) return false;
    return contract.gateway === 'internal' || contract.payment_type === 'carne';
  };

  const showMikrotikResult = (data: any) => {
    const warn = data?.mikrotikWarning || data?.mikrotik_sync_error;
    if (warn) {
      alert(
        `Atenção Mikrotik: ${warn}\n\nO status do contrato foi alterado no Provix. Corrija o NAS/login ou sincronize o secret no equipamento.`,
      );
    }
  };

  const handleActivateClick = () => {
    if (shouldShowCarneOnActivate()) {
      setCarneModal(true);
      return;
    }
    void handleStatus('active');
  };

  const handleStatus = async (status: string) => {
    if (status === 'cancelled' && !confirm('Confirma cancelar este contrato?')) return;
    if (
      status === 'active' &&
      contract?.status === 'inactive' &&
      !shouldShowCarneOnActivate() &&
      !confirm('Confirma ativar este contrato?')
    ) {
      return;
    }
    setStatusLoading(true);
    try {
      const r = await updateContractStatus(contractId, status);
      setSuspendModal(false);
      if (status === 'active') showMikrotikResult(r.data);
      notifyChanged();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao alterar status');
    } finally {
      setStatusLoading(false);
    }
  };

  const handleSyncMikrotik = async () => {
    setSyncLoading(true);
    try {
      const r = await syncContractMikrotik(contractId);
      if (r.data.synced !== false) {
        alert(r.data.message || 'Mikrotik sincronizado');
      }
      notifyChanged();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao sincronizar Mikrotik');
    } finally {
      setSyncLoading(false);
    }
  };

  const handleClearMac = async () => {
    if (
      !confirm(
        'Remover o MAC Address?\n\nUse ao trocar de equipamento. O novo MAC será capturado automaticamente quando o cliente reconectar no PPPoE.',
      )
    ) {
      return;
    }
    setClearingMac(true);
    try {
      await updateContract(contractId, { macAddress: '' });
      notifyChanged();
    } catch (e: any) {
      alert(e?.response?.data?.message || 'Erro ao remover MAC');
    } finally {
      setClearingMac(false);
    }
  };

  const handleReactivate = async () => {
    const msg =
      'Reativar Contrato?\n\nO contrato voltará como INATIVO.\nVocê precisará ativar manualmente para habilitar o PPPoE no Mikrotik.';
    if (!confirm(msg)) return;
    setReactivateLoading(true);
    try {
      const r = await reactivateContract(contractId);
      alert(r.data.message || 'Contrato reativado');
      notifyChanged();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao reativar contrato');
    } finally {
      setReactivateLoading(false);
    }
  };

  const confirmSuspend = async () => {
    setStatusLoading(true);
    try {
      const r = await updateContractStatus(contractId, 'suspended');
      setSuspendModal(false);
      showMikrotikResult(r.data);
      notifyChanged();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao suspender');
    } finally {
      setStatusLoading(false);
    }
  };

  const handleGenerateContract = () => {
    if (hasPlanTemplate === false) {
      alert(
        'Este plano não possui modelo de contrato. Cadastre em Financeiro > Modelos de Contrato.',
      );
      return;
    }
    setContractModal(true);
  };

  const handleVisualizeContract = async () => {
    setGenerating(true);
    try {
      await openContractPreview(contractId);
      setContractModal(false);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao gerar contrato');
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateComodato = async () => {
    if (!hasActiveComodatoEquipment) {
      alert('Sem equipamento em comodato vinculado a este contrato');
      return;
    }
    setGeneratingComodato(true);
    try {
      await openComodatoPreview(contractId);
    } catch (error) {
      alert(extractComodatoApiMessage(error));
    } finally {
      setGeneratingComodato(false);
    }
  };

  if (loadingContract || !contract) {
    return (
      <div className="flex min-h-[320px] items-center justify-center gap-2 text-xs text-gray-500">
        <IoSyncOutline size={20} className="animate-spin" />
        <span>Carregando ficha do contrato...</span>
      </div>
    );
  }

  const installAddress = formatContractInstallAddress(contract);
  const statusMeta = statusPillMeta(contract.status);
  const contractTabs = [
    { id: 'servico' as const, label: 'Serviço', icon: IoDocumentTextOutline },
    ...(canViewStock
      ? [{ id: 'equipamentos' as const, label: 'Equipamentos', icon: IoCubeOutline }]
      : []),
    { id: 'tecnico' as const, label: 'Informações Técnicas', icon: IoSettingsOutline },
  ];

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Cabeçalho da ficha */}
      <div>
        <p className="text-[11px] font-medium text-gray-400 dark:text-white/45">
          Contrato #{contract.id} / {contract.client_name || 'Cliente'}
        </p>
        <h1 className="mt-0.5 text-[22px] font-bold tracking-tight text-gray-900 dark:text-white">
          Visualizar Contrato
        </h1>
      </div>

      {/* Card Hero do Contrato */}
      <section className="rounded-[20px] border border-black/[0.06] bg-white px-6 py-4 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-[#111215] text-xs font-bold text-white dark:bg-white dark:text-[#111215]">
              {initials(contract.client_name || 'CL')}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-[16px] font-bold uppercase tracking-tight text-gray-900 dark:text-white">
                  {contract.client_name || `Contrato #${contract.id}`}
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.bg} ${statusMeta.text}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                  {statusMeta.label}
                </span>
                {(Number(contract.skip_auto_billing) === 1 || contract.skip_auto_billing === true) && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-white/70">
                    Não cobra / Não suspende
                  </span>
                )}
                {contract.unified_billing_parent_id != null &&
                  contract.unified_billing_parent_id !== '' && (
                    <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
                      Unificado no #{contract.unified_billing_parent_id}
                    </span>
                  )}
                {activePromise && (
                  <PaymentPromiseBadge promisedDate={activePromise.promised_date} />
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-white/50">
                Contrato #{contract.id} • {contract.plan_name || 'Sem plano'}
                {contract.cpf_cnpj ? ` • CPF/CNPJ: ${formatDoc(contract.cpf_cnpj)}` : ''}
              </p>
            </div>
          </div>

          {/* Ações do Contrato */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
            >
              <IoArrowBackOutline size={14} />
              <span>Voltar ao cliente</span>
            </button>

            <button
              type="button"
              onClick={() => setEditContractModal(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
            >
              <IoCreateOutline size={14} />
              <span>Alterar Contrato</span>
            </button>

            <button
              type="button"
              onClick={handleGenerateContract}
              disabled={generating}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
            >
              {generating ? (
                <IoSyncOutline size={14} className="animate-spin" />
              ) : (
                <IoDocumentTextOutline size={14} />
              )}
              <span>Gerar Contrato</span>
            </button>

            <button
              type="button"
              onClick={handleGenerateComodato}
              disabled={generatingComodato || hasActiveComodatoEquipment === false}
              title={
                hasActiveComodatoEquipment === false
                  ? 'Sem equipamento em comodato vinculado a este contrato'
                  : undefined
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
            >
              {generatingComodato ? (
                <IoSyncOutline size={14} className="animate-spin" />
              ) : (
                <IoCubeOutline size={14} />
              )}
              <span>Termo de Comodato</span>
            </button>

            {contract.status === 'inactive' && (
              <button
                type="button"
                onClick={handleActivateClick}
                disabled={statusLoading}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#111215] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
              >
                Ativar
              </button>
            )}

            {contract.status === 'active' && (
              <>
                <button
                  type="button"
                  onClick={() => setSuspendModal(true)}
                  disabled={statusLoading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300"
                >
                  Suspender
                </button>
                <button
                  type="button"
                  onClick={() => void handleStatus('cancelled')}
                  disabled={statusLoading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-400"
                >
                  <IoBanOutline size={13} />
                  <span>Cancelar</span>
                </button>
              </>
            )}

            {contract.status === 'suspended' && (
              <>
                <button
                  type="button"
                  onClick={() => void handleStatus('active')}
                  disabled={statusLoading}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#111215] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
                >
                  Reativar
                </button>
                <button
                  type="button"
                  onClick={() => void handleStatus('cancelled')}
                  disabled={statusLoading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-400"
                >
                  <IoBanOutline size={13} />
                  <span>Cancelar</span>
                </button>
              </>
            )}

            {contract.status === 'cancelled' && (
              <button
                type="button"
                onClick={handleReactivate}
                disabled={reactivateLoading}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                {reactivateLoading ? 'Reativando...' : 'Reativar Contrato'}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Aviso de modelo de contrato */}
      {hasPlanTemplate === false && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
          <IoWarningOutline size={15} className="flex-shrink-0" />
          <span>
            O plano deste contrato não possui modelo cadastrado. Acesse Financeiro &gt; Modelos de
            Contrato.
          </span>
        </div>
      )}

      {/* Abas exclusivas do Contrato (sem abas do cliente) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {contractTabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#111215] text-white shadow-sm dark:bg-white dark:text-[#111215]'
                  : 'text-gray-600 hover:bg-black/[0.05] hover:text-gray-900 dark:text-white/65 dark:hover:bg-white/[0.07] dark:hover:text-white'
              }`}
            >
              <Icon size={15} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ABA SERVIÇO */}
      {tab === 'servico' && (
        <div className="space-y-5 text-sm">
          {/* Linha 1: Serviço e Rede (8 cols) + Assinatura Eletrônica (4 cols) */}
          <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
            <div className="rounded-[20px] border border-black/[0.06] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] xl:col-span-8">
              <h3 className="mb-5 flex items-center gap-2 text-[14px] font-bold text-gray-900 dark:text-white">
                <IoGitNetworkOutline size={17} className="text-gray-700 dark:text-white/80" />
                <span>Serviço e Rede</span>
              </h3>

              <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-3">
                <div>
                  <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Tipo
                  </span>
                  <span className="mt-0.5 block text-[13px] font-semibold capitalize text-gray-900 dark:text-white">
                    {contract.type?.replace(/_/g, ' ') || '—'}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Plano
                  </span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-gray-900 dark:text-white">
                      {contract.plan_name || '—'}
                    </span>
                    {contractAllowsPlanChange(contract.status) && (
                      <ChangePlanButton onClick={() => setChangePlanModal(true)} />
                    )}
                  </div>
                </div>

                <div>
                  <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Valor
                  </span>
                  <span className="mt-0.5 block text-[13px] font-semibold tabular-nums text-gray-900 dark:text-white">
                    {fmtCurrency(+contract.price || 0)} / mês
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Modelo contrato
                  </span>
                  <span className="mt-0.5 block text-[13px] font-semibold text-gray-900 dark:text-white">
                    {contract.contract_model_id ? 'Vinculado' : 'Não vinculado'}
                  </span>
                </div>

                <div className="sm:col-span-2">
                  <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Início
                  </span>
                  <span className="mt-0.5 block text-[13px] font-semibold tabular-nums text-gray-900 dark:text-white">
                    {contract.start_date ? formatDateBr(contract.start_date) : '—'}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Mikrotik
                  </span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-gray-900 dark:text-white">
                      {contract.mikrotik_synced ? 'Sincronizado' : 'Não sincronizado'}
                    </span>
                    {contract.pppoe_username && contract.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={handleSyncMikrotik}
                        disabled={syncLoading}
                        className="rounded-lg border border-black/[0.08] bg-white px-2 py-0.5 text-[11px] font-semibold text-gray-700 hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85"
                      >
                        {syncLoading ? 'Sincronizando...' : 'Sincronizar'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <ContractPppoeCredentials
                    contractId={contractId}
                    username={contract.pppoe_username || ''}
                    password={contract.pppoe_password || ''}
                    onUpdated={notifyChanged}
                  />
                </div>

                <div>
                  <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                    MAC Address
                  </span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-semibold text-gray-900 dark:text-white">
                      {contract.mac_address || '—'}
                    </span>
                    {contract.mac_address && (
                      <button
                        type="button"
                        onClick={handleClearMac}
                        disabled={clearingMac}
                        title="Remover MAC (troca de equipamento)"
                        className="rounded-lg border border-black/[0.08] bg-white px-2 py-0.5 text-[11px] font-semibold text-gray-700 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/80"
                      >
                        {clearingMac ? 'Removendo...' : 'Remover'}
                      </button>
                    )}
                  </div>
                  {!contract.mac_address && (
                    <span className="mt-0.5 block text-[11px] text-gray-400">
                      Capturado automaticamente ao conectar no PPPoE
                    </span>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Fabricante Provável
                  </span>
                  <span className="mt-0.5 block text-[13px] font-semibold text-gray-900 dark:text-white">
                    {contract.mac_vendor || '—'}
                  </span>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-6 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
                <div>
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/45">
                    POP
                  </span>
                  <span className="mt-0.5 block text-[13px] font-semibold text-gray-900 dark:text-white">
                    {contract.pop_name || '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/45">
                    NAS
                  </span>
                  <span className="mt-0.5 block text-[13px] font-semibold text-gray-900 dark:text-white">
                    {contract.nas_name || '—'}
                  </span>
                </div>
              </div>

              {contract.mikrotik_sync_error && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                  {contract.mikrotik_sync_error}
                  <button
                    type="button"
                    onClick={handleSyncMikrotik}
                    disabled={syncLoading}
                    className="ml-3 font-semibold underline disabled:opacity-50"
                  >
                    {syncLoading ? 'Sincronizando...' : 'Tentar sincronizar'}
                  </button>
                </div>
              )}
            </div>

            <div className="xl:col-span-4">
              <ContractSignatureCard contractId={contractId} />
            </div>
          </div>

          {/* Linha 2: Endereço e Cobrança */}
          <div className="rounded-[20px] border border-black/[0.06] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
            <h3 className="mb-4 flex items-center gap-2 text-[14px] font-bold text-gray-900 dark:text-white">
              <IoLocationOutline size={17} className="text-gray-700 dark:text-white/80" />
              <span>Endereço e Cobrança</span>
            </h3>

            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                  Endereço de Instalação
                </span>
                {installAddress.freeText && !installAddress.street ? (
                  <p className="mt-1 text-[13px] font-semibold text-gray-900 dark:text-white">
                    {installAddress.freeText}
                  </p>
                ) : (
                  <>
                    <p className="mt-1 text-[13px] font-semibold text-gray-900 dark:text-white">
                      {installAddress.street}
                      {installAddress.number ? `, ${installAddress.number}` : ''}
                      {installAddress.complement ? ` - ${installAddress.complement}` : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500 dark:text-white/55">
                      {installAddress.neighborhood}
                      {installAddress.city ? `, ${installAddress.city}` : ''}
                      {installAddress.state ? ` - ${installAddress.state}` : ''}{' '}
                      {installAddress.zip ? `• CEP ${installAddress.zip}` : ''}
                    </p>
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4 lg:col-span-3">
                <div>
                  <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Tipo
                  </span>
                  <span className="mt-1 block text-[13px] font-semibold text-gray-900 dark:text-white">
                    {contract.payment_type || contract.payment_method
                      ? PAYMENT_TYPE_LABELS[contract.payment_type || contract.payment_method] ||
                        contract.payment_type ||
                        contract.payment_method
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                    Vencimento
                  </span>
                  <span className="mt-1 block text-[13px] font-semibold text-gray-900 dark:text-white">
                    Dia {contract.due_day}
                  </span>
                </div>
              </div>

              <div className="lg:col-span-4">
                <ContractGatewayFields
                  contractId={contractId}
                  gateway={contract.gateway}
                  paymentAccountId={contract.payment_account_id}
                  onSaved={notifyChanged}
                />
              </div>
            </div>
          </div>

          {/* Linha 3: 3 Cards lado a lado (DICI, NFCom, Equipamento do Cliente) */}
          <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-3">
            <ContractDiciFields
              contractId={contractId}
              accessMedium={contract.access_medium}
              accessTechnology={contract.access_technology}
              diciFiberLink={!!contract.dici_fiber_link}
              className="!mt-0"
              onSaved={notifyChanged}
            />
            <ContractGrupoFiscalField
              contractId={contractId}
              nfcomGrupoFiscalId={contract.nfcom_grupo_fiscal_id}
              onSaved={notifyChanged}
            />
            <ContractDeviceFields
              contractId={contractId}
              deviceType={contract.device_type}
              deviceAccessPort={contract.device_access_port}
              onSaved={notifyChanged}
            />
          </div>

          {/* Linha 4: Senha da Central do Cliente */}
          <ContractPortalPassword
            contractId={contractId}
            cpf={contract.cpf_cnpj}
            portalPassword={contract.portal_password}
          />
        </div>
      )}

      {/* ABA EQUIPAMENTOS */}
      {tab === 'equipamentos' && <ContractStockTab contractId={contractId} />}

      {/* ABA INFORMAÇÕES TÉCNICAS */}
      {tab === 'tecnico' && (
        <ContractTechnicalTab
          contractId={contractId}
          clientName={contract.client_name}
          nasId={contract.nas_id}
          ipAddress={contract.ip_address}
          onContractUpdated={notifyChanged}
        />
      )}

      {/* Modais (z-[60] acima do slide-over) */}
      {contractModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <h3 className="mb-1 text-base font-bold text-gray-900 dark:text-white">
              Gerar Contrato
            </h3>
            <p className="mb-4 text-xs text-gray-500">{contract.client_name}</p>
            <p className="mb-6 text-xs leading-relaxed text-gray-600 dark:text-white/65">
              Modelo: <strong className="text-gray-900 dark:text-white">{contract.plan_name}</strong>
              <br />
              Você pode imprimir ou baixar o PDF do contrato preenchido com os dados do cliente.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setContractModal(false)}
                className="rounded-xl border border-black/[0.08] px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-[#F5F6F8] dark:border-white/10 dark:text-white/80"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleVisualizeContract}
                disabled={generating}
                className="rounded-xl bg-[#111215] px-4 py-2 text-xs font-semibold text-white hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
              >
                {generating ? 'Gerando...' : 'Visualizar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {suspendModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <h3 className="mb-2 text-base font-bold text-gray-900 dark:text-white">
              Suspender contrato?
            </h3>
            <p className="mb-6 text-xs leading-relaxed text-gray-600 dark:text-white/65">
              O cliente será redirecionado para a página de bloqueio no Mikrotik (perfil{' '}
              <span className="font-mono font-semibold">suspenso</span>). O plano no sistema não
              será alterado.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuspendModal(false)}
                className="rounded-xl border border-black/[0.08] px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-[#F5F6F8] dark:border-white/10 dark:text-white/80"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmSuspend}
                disabled={statusLoading}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {statusLoading ? 'Suspendendo...' : 'Confirmar suspensão'}
              </button>
            </div>
          </div>
        </div>
      )}

      {changePlanModal && (
        <ChangePlanModal
          open={changePlanModal}
          onClose={() => {
            setChangePlanModal(false);
            notifyChanged();
          }}
          contractId={contractId}
          currentPlanId={contract.service_plan_id}
          currentPlanName={contract.plan_name}
          currentPrice={contract.price}
          popId={contract.pop_id}
          onSuccess={notifyChanged}
        />
      )}

      {editContractModal && (
        <EditContractModal
          open={editContractModal}
          onClose={() => setEditContractModal(false)}
          contractId={contractId}
          contract={contract}
          onSaved={notifyChanged}
        />
      )}

      {carneModal && (
        <CarneModal
          open={carneModal}
          onClose={() => {
            setCarneModal(false);
            notifyChanged();
          }}
          contractId={contractId}
          clientId={clientId}
          clientName={contract.client_name || ''}
          planName={contract.plan_name}
          mode="activate"
          onActivated={(data) => showMikrotikResult(data)}
          onSuccess={() => notifyChanged()}
        />
      )}
    </div>
  );
}

/**
 * Drawer em tela cheia com animação slide da direita para a esquerda.
 */
export default function ContractFullSheet({
  open,
  clientId,
  contractId,
  onClose,
  onChanged,
}: {
  open: boolean;
  clientId: string;
  contractId: string | null;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
      return () => cancelAnimationFrame(raf);
    } else {
      setVisible(false);
      const timer = setTimeout(() => setRendered(false), 300);
      return () => clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!rendered || !contractId || typeof document === 'undefined') return null;

  const stage = document.getElementById('provix-main-stage');
  const containerClass = stage
    ? 'absolute inset-0 z-40 overflow-hidden'
    : 'fixed inset-0 z-50 overflow-hidden';

  const content = (
    <div className={containerClass}>
      {/* Backdrop com fade */}
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/35 backdrop-blur-[1px] transition-opacity duration-300 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Painel sobre a área principal com slide da direita para a esquerda */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Ficha completa do contrato #${contractId}`}
        className={`absolute inset-0 flex flex-col bg-[#F5F6F8] shadow-2xl transition-transform duration-300 ease-out dark:bg-[#0D0E12] ${
          visible ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="custom-scrollbar flex-1 overflow-y-auto px-5 py-6 sm:px-8">
          <ContractFullView
            clientId={clientId}
            contractId={contractId}
            onClose={onClose}
            onChanged={onChanged}
            isDrawer
          />
        </div>
      </div>
    </div>
  );

  return createPortal(content, stage || document.body);
}
