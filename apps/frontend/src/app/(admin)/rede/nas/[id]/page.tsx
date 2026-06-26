'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Wifi, RefreshCw } from 'lucide-react';
import { getNas, testNasConnection, syncNasPlans, syncNasProfiles, getNasSessions, updateNas } from '@/lib/network-api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { VpnConnectivitySection } from '@/components/rede/VpnConnectivitySection';
import { getUser } from '@/lib/auth';

export default function NasDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [nas, setNas] = useState<any>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [emiteNfcom, setEmiteNfcom] = useState(true);
  const [salvandoNfcom, setSalvandoNfcom] = useState(false);

  const providerSlug = getUser()?.provider?.slug || '';

  const load = () => {
    if (id) {
      getNas(id as string).then((r) => {
        setNas(r.data);
        setEmiteNfcom(r.data.emite_nfcom !== 0 && r.data.emite_nfcom !== false);
      }).catch(() => {});
    }
  };
  useEffect(load, [id]);

  const handleSalvarEmiteNfcom = async () => {
    setSalvandoNfcom(true);
    try {
      await updateNas(id as string, { emiteNfcom });
      load();
      alert('Configuracao de emissao NFCom salva.');
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao salvar configuracao NFCom');
    }
    setSalvandoNfcom(false);
  };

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
          <div className="border-t border-gray-200 dark:border-gray-700 pt-3 mt-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={emiteNfcom}
                onChange={(e) => setEmiteNfcom(e.target.checked)}
                className="rounded border-gray-300 text-[#DC2626] focus:ring-primary"
              />
              <span className="font-medium">Emite NFCom</span>
            </label>
            <p className="text-xs text-gray-500 mt-1">
              Quando desligado, contratos deste NAS nao podem emitir nota fiscal NFCom.
            </p>
            <button
              type="button"
              onClick={handleSalvarEmiteNfcom}
              disabled={salvandoNfcom}
              className="mt-2 px-3 py-1.5 text-sm bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg disabled:opacity-50"
            >
              {salvandoNfcom ? 'Salvando...' : 'Salvar NFCom'}
            </button>
          </div>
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
