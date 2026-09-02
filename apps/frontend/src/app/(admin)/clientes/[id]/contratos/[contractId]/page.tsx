'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2, FileText, Settings, Wifi, Package, User, Info } from 'lucide-react';
import {
  updateContractStatus,
  syncContractMikrotik,
  reactivateContract,
  getPppoeSession,
  updateContract,
} from '@/lib/isp-api';
import { getPlanTemplate, openContractPreview } from '@/lib/contract-templates-api';
import {
  extractComodatoApiMessage,
  openComodatoPreview,
} from '@/lib/comodato-api';
import { getContractStock } from '@/lib/stock-api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { TabBar } from '@/components/ui/TabBar';
import { PageHeader } from '@/components/ui/PageHeader';
import api from '@/lib/api';
import ContractTechnicalTab from '@/components/contracts/ContractTechnicalTab';
import ContractStockTab from '@/components/contracts/ContractStockTab';
import { useAuth } from '@/hooks/useAuth';
import { hasModulePermission } from '@/lib/permissions';
import ContractDeviceFields from '@/components/contracts/ContractDeviceFields';
import ContractDiciFields from '@/components/contracts/ContractDiciFields';
import ContractGatewayFields from '@/components/contracts/ContractGatewayFields';
import ContractPortalPassword from '@/components/contracts/ContractPortalPassword';
import ContractGrupoFiscalField from '@/components/contracts/ContractGrupoFiscalField';
import ContractPppoeCredentials from '@/components/contracts/ContractPppoeCredentials';
import { CarneModal } from '@/components/clients/CarneModal';
import ChangePlanModal from '@/components/contracts/ChangePlanModal';
import EditContractModal from '@/components/contracts/EditContractModal';
import { getInternalConfig, getPaymentPromisesByContract } from '@/lib/api';
import PaymentPromiseBadge from '@/components/clients/PaymentPromiseBadge';
import { formatContractInstallAddress } from '@/lib/contract-install-address';
import { CLIENT_FICHA_TABS, clientFichaPath } from '@/lib/client-ficha-tabs';

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  boleto: 'Boleto',
  carne: 'Carne',
};

export default function ContractDetailPage() {
  const { id, contractId } = useParams();
  const router = useRouter();
  const { permissions } = useAuth();
  const canViewStock = hasModulePermission(permissions, 'stock', 'view');
  const [contract, setContract] = useState<any>(null);
  const [tab, setTab] = useState('servico');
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
    api.get(`/isp/contracts/${contractId}`).then(r => setContract(r.data)).catch(() => {});
    getPaymentPromisesByContract(contractId as string)
      .then((r) => {
        const list = Array.isArray(r.data) ? r.data : [];
        const active = list.find((p: { status: string }) => p.status === 'active');
        setActivePromise(active ? { promised_date: active.promised_date } : null);
      })
      .catch(() => setActivePromise(null));
  }, [contractId]);

  /** Consulta sessao PPPoE no Mikrotik e atualiza MAC (caller-id) no contrato. */
  const syncMacFromMikrotik = useCallback(() => {
    if (!contractId) return;
    getPppoeSession(contractId as string)
      .then((r) => {
        if (r.data?.online && r.data?.caller_id) {
          api.get(`/isp/contracts/${contractId}`).then((cr) => setContract(cr.data)).catch(() => {});
        }
      })
      .catch(() => {});
  }, [contractId]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    syncMacFromMikrotik();
  }, [syncMacFromMikrotik]);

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
    getContractStock(contractId as string)
      .then((r) => setHasActiveComodatoEquipment((r.data.installed?.length ?? 0) > 0))
      .catch(() => setHasActiveComodatoEquipment(false));
  }, [contractId]);

  const shouldShowCarneOnActivate = () => {
    if (!contract || contract.status !== 'inactive') return false;
    if (!internalOk) return false;
    return contract.gateway === 'internal' || contract.payment_type === 'carne';
  };

  const handleActivateClick = () => {
    if (shouldShowCarneOnActivate()) {
      setCarneModal(true);
      return;
    }
    handleStatus('active');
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
      const r = await updateContractStatus(contractId as string, status);
      setSuspendModal(false);
      if (status === 'active') showMikrotikResult(r.data);
      load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro');
    }
    setStatusLoading(false);
  };

  const handleSyncMikrotik = async () => {
    setSyncLoading(true);
    try {
      const r = await syncContractMikrotik(contractId as string);
      if (r.data.synced === false) {
        load();
      } else {
        alert(r.data.message || 'Mikrotik sincronizado');
        load();
      }
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao sincronizar Mikrotik');
    }
    setSyncLoading(false);
  };

  const handleClearMac = async () => {
    if (
      !confirm(
        'Remover o MAC Address?\n\nUse ao trocar de equipamento. O novo MAC sera capturado automaticamente quando o cliente reconectar no PPPoE.',
      )
    ) {
      return;
    }
    setClearingMac(true);
    try {
      await updateContract(contractId as string, { macAddress: '' });
      load();
    } catch (e: any) {
      alert(e?.response?.data?.message || 'Erro ao remover MAC');
    } finally {
      setClearingMac(false);
    }
  };

  const handleReactivate = async () => {
    const msg = 'Reativar Contrato?\n\nO contrato voltara como INATIVO.\nVoce precisara ativar manualmente para habilitar o PPPoE no Mikrotik.';
    if (!confirm(msg)) return;
    setReactivateLoading(true);
    try {
      const r = await reactivateContract(contractId as string);
      alert(r.data.message || 'Contrato reativado');
      load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao reativar contrato');
    }
    setReactivateLoading(false);
  };

  const showMikrotikResult = (data: any) => {
    const warn = data?.mikrotikWarning || data?.mikrotik_sync_error;
    if (warn) {
      alert(`Atenção Mikrotik: ${warn}\n\nO status do contrato foi alterado no Provix. Corrija o NAS/login ou sincronize o secret no equipamento.`);
    }
  };

  const confirmSuspend = async () => {
    setStatusLoading(true);
    try {
      const r = await updateContractStatus(contractId as string, 'suspended');
      setSuspendModal(false);
      showMikrotikResult(r.data);
      load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao suspender');
    }
    setStatusLoading(false);
  };

  const handleGenerateContract = () => {
    if (hasPlanTemplate === false) {
      alert('Este plano nao possui modelo de contrato. Cadastre em Financeiro > Modelos de Contrato.');
      return;
    }
    setContractModal(true);
  };

  const handleVisualizeContract = async () => {
    setGenerating(true);
    try {
      await openContractPreview(contractId as string);
      setContractModal(false);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao gerar contrato');
    }
    setGenerating(false);
  };

  const handleGenerateComodato = async () => {
    if (!hasActiveComodatoEquipment) {
      alert('Sem equipamento em comodato vinculado a este contrato');
      return;
    }
    setGeneratingComodato(true);
    try {
      await openComodatoPreview(contractId as string);
    } catch (error) {
      alert(extractComodatoApiMessage(error));
    }
    setGeneratingComodato(false);
  };

  if (!contract) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;

  const installAddress = formatContractInstallAddress(contract);

  const tabs = [
    { id: 'servico', label: 'Servico', icon: FileText },
    { id: 'equipamentos', label: 'Equipamentos', icon: Package },
    { id: 'tecnico', label: 'Informacoes Tecnicas', icon: Settings },
  ].filter((t) => t.id !== 'equipamentos' || canViewStock);

  const clientTabs = CLIENT_FICHA_TABS.filter(
    (t) => t.id !== 'equipamentos' || canViewStock,
  );

  return (
    <div>
      <PageHeader
        avatar={contract.plan_name?.slice(0, 2).toUpperCase()}
        title={contract.plan_name}
        subtitle={contract.client_name}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={contract.status} />
            {(Number(contract.skip_auto_billing) === 1 || contract.skip_auto_billing === true) && (
              <span
                className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                title="Nao gera fatura e nao suspende automaticamente"
              >
                Nao cobra / Nao suspende
              </span>
            )}
            {contract.unified_billing_parent_id != null && contract.unified_billing_parent_id !== '' && (
              <span
                className="inline-flex items-center rounded-full border border-orange-300 bg-orange-50 px-2 py-0.5 text-[10px] font-medium text-orange-800 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200"
                title={`Cobranca no contrato #${contract.unified_billing_parent_id}`}
              >
                Unificado no #{contract.unified_billing_parent_id}
              </span>
            )}
            {activePromise && (
              <PaymentPromiseBadge promisedDate={activePromise.promised_date} />
            )}
          </div>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => router.push(`/clientes/${id}`)} className="btn-neutral text-sm">
              Voltar ao cliente
            </button>
            <button
              type="button"
              onClick={() => setEditContractModal(true)}
              className="btn-neutral text-sm"
            >
              Alterar Contrato
            </button>
            <button type="button" onClick={handleGenerateContract} disabled={generating} className="btn-neutral">
              {generating ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
              Gerar Contrato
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
              className="btn-neutral disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {generatingComodato ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Package size={14} />
              )}
              Gerar Termo de Comodato
            </button>
            {contract.status === 'inactive' && (
              <button type="button" onClick={handleActivateClick} disabled={statusLoading} className="btn-primary disabled:opacity-50">
                Ativar
              </button>
            )}
            {contract.status === 'active' && (
              <>
                <button type="button" onClick={() => setSuspendModal(true)} disabled={statusLoading} className="btn-secondary-orange disabled:opacity-50">
                  Suspender
                </button>
                <button type="button" onClick={() => handleStatus('cancelled')} disabled={statusLoading} className="btn-neutral text-red-600 disabled:opacity-50">
                  Cancelar
                </button>
              </>
            )}
            {contract.status === 'suspended' && (
              <>
                <button type="button" onClick={() => handleStatus('active')} disabled={statusLoading} className="btn-primary disabled:opacity-50">
                  Reativar
                </button>
                <button type="button" onClick={() => handleStatus('cancelled')} disabled={statusLoading} className="btn-neutral text-red-600 disabled:opacity-50">
                  Cancelar
                </button>
              </>
            )}
            {contract.status === 'cancelled' && (
              <button
                type="button"
                onClick={handleReactivate}
                disabled={reactivateLoading}
                className="rounded-lg bg-green-600 px-5 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
              >
                {reactivateLoading ? 'Reativando...' : 'Reativar Contrato'}
              </button>
            )}
          </div>
        }
      />

      {hasPlanTemplate === false && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-400">
          O plano deste contrato nao possui modelo cadastrado. Acesse Financeiro &gt; Modelos de Contrato.
        </div>
      )}

      <TabBar
        tabs={clientTabs}
        active="contratos"
        onChange={(tabId) => router.push(clientFichaPath(id as string, tabId))}
        className="!mb-3"
      />
      <TabBar tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'servico' && (
        <div className="flex flex-col gap-6 text-sm">
          <div className="provix-card">
            <h3 className="provix-card-title">
              <Wifi size={16} className="provix-card-title-icon" />
              Servico e Rede
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <span className="provix-label block">Tipo</span>
                <span className="provix-value capitalize">{contract.type?.replace(/_/g, ' ') || '-'}</span>
              </div>
              <div>
                <span className="provix-label block">Plano</span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="provix-value">{contract.plan_name}</span>
                  {contract.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => setChangePlanModal(true)}
                      style={{
                        background: 'rgba(249,115,22,0.12)',
                        color: '#F97316',
                        border: '0.5px solid rgba(249,115,22,0.3)',
                        borderRadius: '6px',
                        padding: '4px 12px',
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      Trocar Plano
                    </button>
                  )}
                </div>
              </div>
              <div>
                <span className="provix-label block">Valor</span>
                <span className="provix-value">R$ {(+contract.price).toFixed(2)}</span>
              </div>
              <div>
                <span className="provix-label block">Modelo contrato</span>
                <span className="provix-value">{contract.contract_model_id ? 'Vinculado' : 'Nao vinculado'}</span>
              </div>
              <div>
                <span className="provix-label block">Inicio</span>
                <span className="provix-value">{contract.start_date ? new Date(contract.start_date).toLocaleDateString('pt-BR') : '-'}</span>
              </div>
              <div>
                <span className="provix-label block">Mikrotik</span>
                <span className="provix-value">{contract.mikrotik_synced ? 'Sincronizado' : 'Nao sincronizado'}</span>
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <ContractPppoeCredentials
                  contractId={contractId as string}
                  username={contract.pppoe_username || ''}
                  onUpdated={load}
                />
              </div>
              <div className="lg:col-span-2">
                <span className="provix-label block">MAC Address (Mikrotik)</span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="provix-value font-mono">{contract.mac_address || '-'}</span>
                  {contract.mac_address && (
                    <button
                      type="button"
                      onClick={handleClearMac}
                      disabled={clearingMac}
                      title="Remover MAC (troca de equipamento)"
                      className="text-xs text-red-600 underline disabled:opacity-50 dark:text-red-400"
                    >
                      {clearingMac ? 'Removendo...' : 'Remover'}
                    </button>
                  )}
                  {contract.mac_vendor ? (
                    <span
                      className="inline-flex items-center gap-1 text-xs text-gray-500"
                      title="Identificacao pelo registro OUI da IEEE. O prefixo do MAC indica quem registrou o bloco, que pode ser o fabricante do chip e nao a marca do produto final."
                    >
                      Fabricante provavel: {contract.mac_vendor}
                      <Info size={12} className="shrink-0 opacity-70" aria-hidden />
                    </span>
                  ) : null}
                </div>
                {!contract.mac_address && (
                  <span className="mt-0.5 block text-xs text-gray-500">
                    Preenchido automaticamente quando o cliente estiver online no PPPoE
                  </span>
                )}
              </div>
              <div>
                <span className="provix-label block">POP</span>
                <span className="provix-value">{contract.pop_name || '—'}</span>
              </div>
              <div>
                <span className="provix-label block">NAS</span>
                <span className="provix-value">{contract.nas_name || '—'}</span>
              </div>
              {contract.mikrotik_sync_error && (
                <div className="lg:col-span-5 rounded bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-400">
                  {contract.mikrotik_sync_error}
                  <button
                    type="button"
                    onClick={handleSyncMikrotik}
                    disabled={syncLoading}
                    className="ml-3 underline font-medium disabled:opacity-50"
                  >
                    {syncLoading ? 'Sincronizando...' : 'Tentar sincronizar'}
                  </button>
                </div>
              )}
              {!contract.mikrotik_synced && contract.pppoe_username && !contract.mikrotik_sync_error && (
                <div className="lg:col-span-5">
                  <button
                    type="button"
                    onClick={handleSyncMikrotik}
                    disabled={syncLoading}
                    className="text-xs text-[#DC2626] underline disabled:opacity-50"
                  >
                    {syncLoading ? 'Sincronizando Mikrotik...' : 'Sincronizar Mikrotik'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="provix-card">
            <h3 className="provix-card-title">
              <User size={16} className="provix-card-title-icon" />
              Endereco e Cobranca
            </h3>
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 lg:gap-8">
              <div className="min-w-0 space-y-4">
                <div>
                  <span className="provix-label block">Endereco</span>
                  {installAddress.freeText && !installAddress.street ? (
                    <p className="provix-value text-[13px]">{installAddress.freeText}</p>
                  ) : (
                    <>
                      <p className="provix-value text-[13px]">
                        {installAddress.street}{installAddress.number ? `, ${installAddress.number}` : ''}{installAddress.complement ? ` - ${installAddress.complement}` : ''}
                      </p>
                      <p className="provix-label mt-1 text-[13px]">
                        {installAddress.neighborhood}{installAddress.city ? `, ${installAddress.city}` : ''}{installAddress.state ? ` - ${installAddress.state}` : ''} {installAddress.zip}
                      </p>
                    </>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="provix-label block">Tipo de Pagamento</span>
                    <span className="provix-value">{(contract.payment_type || contract.payment_method) ? (PAYMENT_TYPE_LABELS[contract.payment_type || contract.payment_method] || contract.payment_type || contract.payment_method) : '—'}</span>
                  </div>
                  <div>
                    <span className="provix-label block">Vencimento</span>
                    <span className="provix-value">Dia {contract.due_day}</span>
                  </div>
                </div>
              </div>
              <div className="shrink-0">
                <ContractGatewayFields
                  contractId={contractId as string}
                  gateway={contract.gateway}
                  paymentAccountId={contract.payment_account_id}
                  onSaved={load}
                />
              </div>
            </div>
          </div>

          <ContractGrupoFiscalField
            contractId={contractId as string}
            nfcomGrupoFiscalId={contract.nfcom_grupo_fiscal_id}
            onSaved={load}
          />
          <ContractDiciFields
            contractId={contractId as string}
            accessMedium={contract.access_medium}
            accessTechnology={contract.access_technology}
            diciFiberLink={!!contract.dici_fiber_link}
            onSaved={load}
          />
          <ContractDeviceFields
            contractId={contractId as string}
            deviceType={contract.device_type}
            deviceAccessPort={contract.device_access_port}
            onSaved={load}
          />
          <ContractPortalPassword contractId={contractId as string} />
        </div>
      )}

      {tab === 'equipamentos' && contractId && (
        <ContractStockTab contractId={contractId as string} />
      )}

      {tab === 'tecnico' && contractId && (
        <ContractTechnicalTab
          contractId={contractId as string}
          clientName={contract.client_name}
          nasId={contract.nas_id}
          ipAddress={contract.ip_address}
          onContractUpdated={load}
        />
      )}

      {contractModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-md w-full border border-gray-200 dark:border-gray-800 shadow-xl">
            <h3 className="text-lg font-semibold mb-1">Gerar Contrato</h3>
            <p className="text-sm text-gray-500 mb-4">{contract.client_name}</p>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
              Modelo: <strong>{contract.plan_name}</strong>
              <br />
              Voce pode imprimir ou baixar o PDF do contrato preenchido com os dados do cliente.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setContractModal(false)} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">Cancelar</button>
              <button type="button" onClick={handleVisualizeContract} disabled={generating} className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm disabled:opacity-50">
                {generating ? 'Gerando...' : 'Visualizar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {suspendModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-md w-full border border-gray-200 dark:border-gray-800 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">⚠️ Suspender contrato?</h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
              O cliente será redirecionado para a página de bloqueio no Mikrotik (perfil <span className="font-mono">suspenso</span>).
              O plano no sistema não será alterado.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSuspendModal(false)} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">Cancelar</button>
              <button type="button" onClick={confirmSuspend} disabled={statusLoading} className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm disabled:opacity-50">
                {statusLoading ? 'Suspendendo...' : 'Confirmar suspensão'}
              </button>
            </div>
          </div>
        </div>
      )}

      {changePlanModal && contract && (
        <ChangePlanModal
          open={changePlanModal}
          onClose={() => {
            setChangePlanModal(false);
            load();
          }}
          contractId={contractId as string}
          currentPlanId={contract.service_plan_id}
          currentPlanName={contract.plan_name}
          currentPrice={contract.price}
          popId={contract.pop_id}
          onSuccess={load}
        />
      )}

      {editContractModal && contract && (
        <EditContractModal
          open={editContractModal}
          onClose={() => setEditContractModal(false)}
          contractId={contractId as string}
          contract={contract}
          onSaved={load}
        />
      )}

      {carneModal && contract && (
        <CarneModal
          open={carneModal}
          onClose={() => {
            setCarneModal(false);
            load();
          }}
          contractId={contractId as string}
          clientId={id as string}
          clientName={contract.client_name || ''}
          planName={contract.plan_name}
          mode="activate"
          onActivated={(data) => showMikrotikResult(data)}
          onSuccess={() => load()}
        />
      )}

    </div>
  );
}
