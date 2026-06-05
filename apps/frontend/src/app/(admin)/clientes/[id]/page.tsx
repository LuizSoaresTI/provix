'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Pencil } from 'lucide-react';
import { getClient } from '@/lib/isp-api';
import { getClientServiceOrders } from '@/lib/service-orders-api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import ServiceOrderStatusBadge from '@/components/service-orders/ServiceOrderStatusBadge';
import ClientDocumentsTab from '@/components/clients/ClientDocumentsTab';
import ClientNotesTab from '@/components/clients/ClientNotesTab';
import ClientHistoryTab from '@/components/clients/ClientHistoryTab';
import ClientBillingTab from '@/components/clients/ClientBillingTab';
import api from '@/lib/api';

export default function ClienteDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [client, setClient] = useState<any>(null);
  const [contracts, setContracts] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [tab, setTab] = useState('dados');

  useEffect(() => {
    if (!id) return;
    getClient(id as string).then(r => setClient(r.data)).catch(() => {});
    api.get(`/isp/contracts/client/${id}`).then(r => setContracts(r.data)).catch(() => {});
    getClientServiceOrders(id as string).then(r => setOrders(r.data)).catch(() => {});
  }, [id]);

  if (!client) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;

  const tabs = ['dados', 'contratos', 'ordens', 'financeiro', 'documentos', 'anotacoes', 'historico'];
  const tabLabels: Record<string, string> = {
    dados: 'Dados',
    contratos: 'Contratos',
    ordens: 'Ordens de Servico',
    financeiro: 'Financeiro',
    documentos: 'Documentos',
    anotacoes: 'Anotacoes',
    historico: 'Historico',
  };

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#DC2626] flex items-center justify-center text-white font-bold text-sm">{client.name?.slice(0, 2).toUpperCase()}</div>
          <div>
            <h1 className="text-xl font-bold">{client.name}</h1>
            <p className="text-sm text-gray-500">{client.cpf_cnpj} · {client.phone || client.whatsapp || client.email}</p>
          </div>
          <StatusBadge status={client.status} />
        </div>
        <button onClick={() => router.push(`/clientes/${id}/editar`)} className="flex items-center gap-2 px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800"><Pencil size={14} />Editar</button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700 mb-6 overflow-x-auto">
        {tabs.map(t => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${tab === t ? 'border-[#DC2626] text-[#DC2626]' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>{tabLabels[t]}</button>
        ))}
      </div>

      {/* Tab: Dados */}
      {tab === 'dados' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5 space-y-2 text-sm">
            <h3 className="font-semibold mb-3">Dados Pessoais</h3>
            <div className="flex justify-between"><span className="text-gray-500">Nome</span><span>{client.name}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">CPF/CNPJ</span><span>{client.cpf_cnpj || '-'}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">RG</span><span>{client.rg || '-'}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Nascimento</span><span>{client.birth_date ? new Date(client.birth_date).toLocaleDateString('pt-BR') : '-'}</span></div>
          </div>
          <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5 space-y-2 text-sm">
            <h3 className="font-semibold mb-3">Contato</h3>
            <div className="flex justify-between"><span className="text-gray-500">E-mail</span><span>{client.email || '-'}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Telefone</span><span>{client.phone || '-'}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">WhatsApp</span><span>{client.whatsapp || '-'}</span></div>
          </div>
          <div className="md:col-span-2 bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5 text-sm">
            <h3 className="font-semibold mb-3">Endereco</h3>
            <p>{client.address_street}{client.address_number ? `, ${client.address_number}` : ''}{client.address_complement ? ` - ${client.address_complement}` : ''}</p>
            <p className="text-gray-500">{client.address_neighborhood}{client.address_city ? `, ${client.address_city}` : ''}{client.address_state ? ` - ${client.address_state}` : ''} {client.address_zip}</p>
          </div>
        </div>
      )}

      {/* Tab: Contratos */}
      {tab === 'contratos' && (
        <div>
          <div className="flex justify-end mb-4"><button onClick={() => router.push(`/contratos/novo?clientId=${id}`)} className="px-3 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium">Novo contrato</button></div>
          <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-gray-200 dark:border-gray-800">
                <th className="text-left p-3 text-gray-500 font-medium">Plano</th>
                <th className="text-left p-3 text-gray-500 font-medium">Login PPPoE</th>
                <th className="text-left p-3 text-gray-500 font-medium">Valor</th>
                <th className="text-left p-3 text-gray-500 font-medium">Venc.</th>
                <th className="text-left p-3 text-gray-500 font-medium">Status</th>
              </tr></thead>
              <tbody>
                {contracts.length === 0 ? <tr><td colSpan={5} className="p-4 text-center text-gray-500">Nenhum contrato</td></tr> :
                contracts.map((c: any) => (
                  <tr key={c.id} className="border-b border-gray-100 dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer" onClick={() => router.push(`/clientes/${id}/contratos/${c.id}`)}>
                    <td className="p-3 font-medium">{c.plan_name || '-'}</td>
                    <td className="p-3 font-mono text-xs">{c.pppoe_username || '-'}</td>
                    <td className="p-3">R$ {(+c.price).toFixed(2)}</td>
                    <td className="p-3">Dia {c.due_day}</td>
                    <td className="p-3"><StatusBadge status={c.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Ordens de Servico */}
      {tab === 'ordens' && (
        <div className="space-y-3">
          {orders.length === 0 ? <p className="text-gray-500 text-center py-8">Nenhuma ordem de servico</p> :
          orders.map((o: any) => (
            <div key={o.id} className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-4 flex items-center justify-between">
              <div>
                <span className="font-medium">OS #{o.id}</span>
                <span className="text-gray-500 mx-2">·</span>
                <span className="text-sm capitalize">{o.type?.replace('_', ' ')}</span>
                {o.technician_name && <span className="text-gray-500 text-sm ml-2">· {o.technician_name}</span>}
                {o.scheduled_at && <span className="text-gray-500 text-sm ml-2">· {new Date(o.scheduled_at).toLocaleString('pt-BR')}</span>}
              </div>
              <ServiceOrderStatusBadge status={o.status} />
            </div>
          ))}
        </div>
      )}

      {tab === 'financeiro' && (
        <ClientBillingTab clientId={id as string} clientName={client.name} contracts={contracts} />
      )}

      {tab === 'documentos' && (
        <ClientDocumentsTab clientId={id as string} contracts={contracts} />
      )}

      {tab === 'anotacoes' && (
        <ClientNotesTab clientId={id as string} contracts={contracts} />
      )}

      {tab === 'historico' && (
        <ClientHistoryTab clientId={id as string} />
      )}
    </div>
  );
}
