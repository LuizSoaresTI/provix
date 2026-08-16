'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Server, RefreshCw, Wifi, Pencil, Trash2 } from 'lucide-react';
import { getNasList, testNasConnection, syncNasPlans, deleteNas } from '@/lib/network-api';
import { StatusBadge } from '@/components/ui/StatusBadge';

const typeLabels: Record<string, string> = { mikrotik_api: 'Mikrotik API', mikrotik_radius: 'Mikrotik RADIUS', huawei: 'Huawei', cisco: 'Cisco', juniper: 'Juniper', radius_nas: 'RADIUS (BRAS/Huawei)' };

export default function NasListPage() {
  const router = useRouter();
  const [nasList, setNasList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetch = () => { setLoading(true); getNasList().then(r => setNasList(r.data)).catch(() => {}).finally(() => setLoading(false)); };
  useEffect(fetch, []);

  const handleTest = async (id: string) => { const r = await testNasConnection(id); alert(r.data.success ? `✅ ${r.data.message} — ${r.data.identity}` : `❌ ${r.data.message}`); fetch(); };
  const handleSync = async (id: string) => { const r = await syncNasPlans(id); alert(`${r.data.synced} plano(s) sincronizado(s)`); fetch(); };

  const handleDelete = async (nas: { id: string; name: string }) => {
    if (!confirm(`Excluir o NAS "${nas.name}"?\n\nEsta ação não pode ser desfeita.`)) return;
    setDeletingId(nas.id);
    try {
      await deleteNas(nas.id);
      fetch();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao excluir NAS');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">NAS</h1>
        <button onClick={() => router.push('/rede/nas/novo')} className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium"><Plus size={16} />Novo NAS</button>
      </div>
      <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-gray-200 dark:border-gray-800">
            <th className="text-left p-3 font-medium text-gray-500">Nome</th>
            <th className="text-left p-3 font-medium text-gray-500">Tipo</th>
            <th className="text-left p-3 font-medium text-gray-500">POP</th>
            <th className="text-left p-3 font-medium text-gray-500">Host</th>
            <th className="text-left p-3 font-medium text-gray-500">Status</th>
            <th className="text-left p-3 font-medium text-gray-500">Ações</th>
          </tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={6} className="p-4"><div className="h-4 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div></td></tr> :
            nasList.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-gray-500"><Server size={40} className="mx-auto mb-2 opacity-50" />Nenhum NAS cadastrado</td></tr> :
            nasList.map(nas => (
              <tr key={nas.id} className="border-b border-gray-100 dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                <td className="p-3 font-medium"><button onClick={() => router.push(`/rede/nas/${nas.id}`)} className="text-primary hover:underline">{nas.name}</button></td>
                <td className="p-3"><span className="px-2 py-0.5 rounded text-xs bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300">{typeLabels[nas.type] || nas.type}</span></td>
                <td className="p-3 text-gray-500">{nas.pop_name || '-'}</td>
                <td className="p-3 font-mono text-xs">{nas.host}:{nas.port}</td>
                <td className="p-3"><StatusBadge status={nas.last_check_status || 'offline'} /></td>
                <td className="p-3 flex gap-1">
                  {nas.type === 'mikrotik_api' && <button onClick={() => handleTest(nas.id)} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded" title="Testar"><Wifi size={14} /></button>}
                  {nas.type === 'mikrotik_api' && <button onClick={() => handleSync(nas.id)} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded" title="Sincronizar"><RefreshCw size={14} /></button>}
                  <button onClick={() => router.push(`/rede/nas/${nas.id}/editar`)} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded" title="Editar"><Pencil size={14} /></button>
                  <button onClick={() => handleDelete(nas)} disabled={deletingId === nas.id} className="p-1 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 rounded disabled:opacity-50" title="Excluir"><Trash2 size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
