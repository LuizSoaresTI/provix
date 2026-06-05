'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2, FileText } from 'lucide-react';
import { updateContractStatus } from '@/lib/isp-api';
import ContractOccurrencesTab from '@/components/contracts/ContractOccurrencesTab';
import { getInvoices } from '@/lib/invoices-api';
import { getPlanTemplate, openContractPreview } from '@/lib/contract-templates-api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import api from '@/lib/api';
import ContractTechnicalTab from '@/components/contracts/ContractTechnicalTab';

export default function ContractDetailPage() {
  const { id, contractId } = useParams();
  const router = useRouter();
  const [contract, setContract] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [tab, setTab] = useState('servico');
  const [generating, setGenerating] = useState(false);
  const [contractModal, setContractModal] = useState(false);
  const [hasPlanTemplate, setHasPlanTemplate] = useState<boolean | null>(null);
  const [suspendModal, setSuspendModal] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);

  const load = () => {
    if (!contractId) return;
    api.get(`/isp/contracts/${contractId}`).then(r => setContract(r.data)).catch(() => {});
    getInvoices({ contractId }).then(r => setInvoices(r.data?.data || [])).catch(() => {});
  };
  useEffect(load, [contractId]);

  useEffect(() => {
    if (!contract?.service_plan_id) return;
    getPlanTemplate(contract.service_plan_id)
      .then((r) => setHasPlanTemplate(!!r.data.contract_template))
      .catch(() => setHasPlanTemplate(false));
  }, [contract?.service_plan_id]);

  const handleStatus = async (status: string) => {
    if (status === 'cancelled' && !confirm('Confirma cancelar este contrato?')) return;
    if (status === 'active' && contract?.status === 'inactive' && !confirm('Confirma ativar este contrato?')) return;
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

  if (!contract) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;

  const tabs = ['servico', 'tecnico', 'ordens', 'financeiro'];
  const tabLabels: Record<string, string> = { servico: 'Serviço', tecnico: 'Informações Técnicas', ordens: 'Ocorrências', financeiro: 'Financeiro' };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push(`/clientes/${id}`)} className="text-sm text-gray-500 hover:text-gray-700">← {contract.client_name}</button>
          <h1 className="text-xl font-bold">{contract.plan_name}</h1>
          <StatusBadge status={contract.status} />
        </div>
        <div className="flex gap-2">
          <button onClick={handleGenerateContract} disabled={generating} className="flex items-center gap-2 px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">
            {generating ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
            Gerar Contrato
          </button>
          {contract.status === 'inactive' && (
            <button onClick={() => handleStatus('active')} disabled={statusLoading} className="px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm disabled:opacity-50">Ativar</button>
          )}
          {contract.status === 'active' && (
            <>
              <button onClick={() => setSuspendModal(true)} disabled={statusLoading} className="px-3 py-2 border border-orange-500 text-orange-500 rounded-lg text-sm hover:bg-orange-50 dark:hover:bg-orange-900/20 disabled:opacity-50">Suspender</button>
              <button onClick={() => handleStatus('cancelled')} disabled={statusLoading} className="px-3 py-2 border border-red-500 text-red-500 rounded-lg text-sm hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50">Cancelar</button>
            </>
          )}
          {contract.status === 'suspended' && (
            <>
              <button onClick={() => handleStatus('active')} disabled={statusLoading} className="px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm disabled:opacity-50">Reativar</button>
              <button onClick={() => handleStatus('cancelled')} disabled={statusLoading} className="px-3 py-2 border border-red-500 text-red-500 rounded-lg text-sm hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50">Cancelar</button>
            </>
          )}
          <button onClick={() => router.push(`/clientes/${id}`)} className="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Voltar</button>
        </div>
      </div>

      {hasPlanTemplate === false && (
        <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-sm text-amber-700 dark:text-amber-400">
          O plano deste contrato nao possui modelo cadastrado. Acesse Financeiro &gt; Modelos de Contrato.
        </div>
      )}

      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700 mb-6">
        {tabs.map(t => <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === t ? 'border-[#DC2626] text-[#DC2626]' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>{tabLabels[t]}</button>)}
      </div>

      {tab === 'servico' && (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5 space-y-3 text-sm">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div><span className="text-gray-500 block">Tipo</span><span className="capitalize">{contract.type?.replace(/_/g, ' ') || '-'}</span></div>
            <div><span className="text-gray-500 block">Login PPPoE</span><span className="font-mono">{contract.pppoe_username || '-'}</span></div>
            <div><span className="text-gray-500 block">Senha PPPoE</span><span className="font-mono">{contract.pppoe_password || '••••'}</span></div>
            <div><span className="text-gray-500 block">Plano</span><span>{contract.plan_name}</span></div>
            <div><span className="text-gray-500 block">Valor</span><span>R$ {(+contract.price).toFixed(2)}</span></div>
            <div><span className="text-gray-500 block">Vencimento</span><span>Dia {contract.due_day}</span></div>
            <div><span className="text-gray-500 block">MAC Address</span><span className="font-mono">{contract.mac_address || '-'}</span></div>
            <div><span className="text-gray-500 block">Início</span><span>{contract.start_date ? new Date(contract.start_date).toLocaleDateString('pt-BR') : '-'}</span></div>
            <div><span className="text-gray-500 block">Mikrotik</span><span>{contract.mikrotik_synced ? '✅ Sincronizado' : '⚠️ Não sincronizado'}</span></div>
            {contract.mikrotik_sync_error && (
              <div className="md:col-span-3 p-2 rounded bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400 text-xs">
                Erro Mikrotik: {contract.mikrotik_sync_error}
              </div>
            )}
            <div><span className="text-gray-500 block">NAS</span><span>{contract.nas_name || contract.nas_id || '— (usa POP ou primeiro NAS)'}</span></div>
            <div><span className="text-gray-500 block">Modelo contrato</span><span>{contract.contract_model_id ? '✅ Vinculado' : '⬜ Não vinculado'}</span></div>
          </div>
        </div>
      )}

      {tab === 'tecnico' && contractId && (
        <ContractTechnicalTab contractId={contractId as string} />
      )}

      {tab === 'ordens' && contractId && (
        <ContractOccurrencesTab
          contractId={contractId as string}
          contractLabel={contract ? `${contract.client_name} • ${contract.plan_name}` : undefined}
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

      {tab === 'financeiro' && (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-200 dark:border-gray-800"><th className="text-left p-3 text-gray-500">Mês</th><th className="text-left p-3 text-gray-500">Vencimento</th><th className="text-right p-3 text-gray-500">Total</th><th className="text-left p-3 text-gray-500">Status</th></tr></thead>
            <tbody>
              {invoices.length === 0 ? <tr><td colSpan={4} className="p-4 text-center text-gray-500">Nenhuma fatura</td></tr> :
              invoices.map((inv: any) => (
                <tr key={inv.id} className="border-b border-gray-100 dark:border-gray-800 last:border-0"><td className="p-3">{inv.reference_month}</td><td className="p-3">{new Date(inv.due_date).toLocaleDateString('pt-BR')}</td><td className="p-3 text-right font-medium">R$ {(+inv.total).toFixed(2)}</td><td className="p-3"><StatusBadge status={inv.status} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
