'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Wifi, RefreshCw, Pencil, Trash2 } from 'lucide-react';
import { getNas, testNasConnection, syncNasPlans, syncNasProfiles, getNasSessions, deleteNas } from '@/lib/network-api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { VpnConnectivitySection } from '@/components/rede/VpnConnectivitySection';
import NasFixedIpPoolCard from '@/components/rede/NasFixedIpPoolCard';
import { getUser } from '@/lib/auth';

export default function NasDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [nas, setNas] = useState<any>(null);
  const [sessions, setSessions] = useState<any[]>([]);

  const providerSlug = getUser()?.provider?.slug || '';

  const load = () => { if (id) getNas(id as string).then(r => setNas(r.data)).catch(() => {}); };
  useEffect(load, [id]);

  const handleTest = async () => {
    const r = await testNasConnection(id as string);
    alert(r.data.success ? `✅ ${r.data.identity}` : `❌ ${r.data.message}`);
    load();
  };

  const handleSync = async () => {
    try {
      const r = await syncNasPlans(id as string);
      const msg = r.data.message || `${r.data.synced} plano(s) sincronizado(s)`;
      if (r.data.errors?.length) {
        alert(`${msg}\n\nErros:\n${r.data.errors.join('\n')}`);
      } else {
        alert(msg);
      }
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao sincronizar planos');
    }
    load();
  };

  const handleSyncProfiles = async () => {
    try {
      const r = await syncNasProfiles(id as string);
      alert(r.data.message || 'Perfis sincronizados com sucesso');
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao sincronizar perfis');
    }
    load();
  };

  const loadSessions = async () => {
    try { const r = await getNasSessions(id as string); setSessions(r.data); }
    catch { setSessions([]); }
  };

  const handleDelete = async () => {
    if (!confirm(`Excluir o NAS "${nas.name}"?\n\nEsta ação não pode ser desfeita.`)) return;
    try {
      await deleteNas(id as string);
      router.push('/rede/nas');
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao excluir NAS');
    }
  };

  if (!nas) return <div className="flex justify-center py-12">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
  </div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">{nas.name}</h1>
          <StatusBadge status={nas.last_check_status || 'offline'} />
        </div>
        <div className="flex gap-2">
          {nas.type === 'mikrotik_api' && <>
            <button onClick={handleTest} className="flex items-center gap-2 px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800"><Wifi size={14} />Testar</button>
            <button onClick={handleSync} className="flex items-center gap-2 px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800"><RefreshCw size={14} />Sincronizar planos</button>
            <button onClick={handleSyncProfiles} className="flex items-center gap-2 px-3 py-2 border border-orange-500 text-orange-600 rounded-lg text-sm hover:bg-orange-50 dark:hover:bg-orange-900/20"><RefreshCw size={14} />Sincronizar perfis Mikrotik</button>
          </>}
          <button onClick={() => router.push(`/rede/nas/${id}/editar`)} className="flex items-center gap-2 px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800"><Pencil size={14} />Editar</button>
          <button onClick={handleDelete} className="flex items-center gap-2 px-3 py-2 border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950/40 rounded-lg text-sm"><Trash2 size={14} />Excluir</button>
          <button onClick={() => router.push('/rede/nas')} className="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Voltar</button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5 space-y-3 text-sm">
          <h3 className="font-semibold text-base mb-3">Informações</h3>
          <div className="flex justify-between"><span className="text-gray-500">Tipo</span><span>{nas.type}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Host</span><span className="font-mono">{nas.host}:{nas.port}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">POP</span><span>{nas.pop_name || '-'}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Perfil suspensão</span><span className="font-mono">suspenso</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Pool bloqueio</span><span className="font-mono">bloqueio (10.24.0.0/22)</span></div>
          {nas.last_check_at && <div className="flex justify-between"><span className="text-gray-500">Última verificação</span><span>{new Date(nas.last_check_at).toLocaleString('pt-BR')}</span></div>}
          {nas.last_sync_at && <div className="flex justify-between"><span className="text-gray-500">Última sincronização</span><span>{new Date(nas.last_sync_at).toLocaleString('pt-BR')}</span></div>}
        </div>

        {nas.type === 'mikrotik_api' && providerSlug && (
          <VpnConnectivitySection
            nasId={id as string}
            providerSlug={providerSlug}
            connectionType={nas.connection_type}
            vpnTunnelIp={nas.vpn_tunnel_ip}
            onUpdated={load}
          />
        )}
      </div>

      <NasFixedIpPoolCard
        nasId={id as string}
        initialStart={nas.fixed_ip_range_start}
        initialEnd={nas.fixed_ip_range_end}
        onSaved={load}
      />

      {nas.type === 'mikrotik_api' && <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold">Sessões PPPoE</h3>
          <button onClick={loadSessions} className="text-sm text-primary hover:underline">Carregar sessões</button>
        </div>
        {sessions.length > 0 ? (
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-200 dark:border-gray-800">
              <th className="text-left p-2 text-gray-500">Login</th>
              <th className="text-left p-2 text-gray-500">Profile</th>
              <th className="text-left p-2 text-gray-500">Status</th>
            </tr></thead>
            <tbody>{sessions.map((s: any, i: number) => (
              <tr key={i} className="border-b border-gray-100 dark:border-gray-800 last:border-0">
                <td className="p-2 font-mono text-xs">{s.name}</td>
                <td className="p-2">{s.profile}</td>
                <td className="p-2"><StatusBadge status={s.disabled === 'true' ? 'offline' : 'online'} /></td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="text-sm text-gray-500">Clique em "Carregar sessões" para ver os secrets.</p>}
      </div>}
    </div>
  );
}
