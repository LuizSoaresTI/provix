'use client';
import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getNas, updateNas, getPops, deleteNas } from '@/lib/network-api';

export default function EditarNasPage() {
  const { id } = useParams();
  const router = useRouter();
  const [pops, setPops] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState({
    popIds: [] as number[],
    name: '',
    type: 'mikrotik_api',
    host: '',
    port: 8728,
    username: '',
    password: '',
    radiusSecret: '',
    radiusPort: 1812,
    radiusIncomingHost: '',
    radiusMacCheck: false,
    blockingProfile: 'bloqueio',
    blockingPool: '10.24.0.0/22',
    notes: '',
    connectionType: 'direct',
    vpnTunnelIp: '',
    fixedIpRangeStart: '',
    fixedIpRangeEnd: '',
  });

  useEffect(() => {
    getPops().then(r => setPops(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) return;
    getNas(id as string)
      .then(r => {
        const nas = r.data;
        setForm({
          popIds: Array.isArray(nas.pop_ids)
            ? nas.pop_ids.map((n: number) => Number(n)).filter((n: number) => n > 0)
            : nas.pop_id
              ? [Number(nas.pop_id)]
              : [],
          name: nas.name || '',
          type: nas.type || 'mikrotik_api',
          host: nas.host || '',
          port: nas.port || 8728,
          username: nas.username || '',
          password: '',
          radiusSecret: '',
          radiusPort: nas.radius_port || 1812,
          radiusIncomingHost: nas.radius_incoming_host || '',
          radiusMacCheck: !!(nas.radius_mac_check === 1 || nas.radius_mac_check === true),
          blockingProfile: nas.blocking_profile || 'bloqueio',
          blockingPool: nas.blocking_pool || '10.24.0.0/22',
          notes: nas.notes || '',
          connectionType: nas.connection_type || 'direct',
          vpnTunnelIp: nas.vpn_tunnel_ip || '',
          fixedIpRangeStart: nas.fixed_ip_range_start || '',
          fixedIpRangeEnd: nas.fixed_ip_range_end || '',
        });
      })
      .catch(() => alert('NAS não encontrado'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        popIds: form.popIds,
        name: form.name,
        type: form.type,
        host: form.host,
        port: form.port,
        username: form.username || undefined,
        radiusPort: form.radiusPort,
        radiusIncomingHost: form.radiusIncomingHost || null,
        radiusMacCheck: form.radiusMacCheck,
        blockingProfile: form.blockingProfile,
        blockingPool: form.blockingPool,
        notes: form.notes,
        connectionType: form.connectionType,
        vpnTunnelIp: form.vpnTunnelIp || null,
        fixedIpRangeStart: form.fixedIpRangeStart || null,
        fixedIpRangeEnd: form.fixedIpRangeEnd || null,
      };
      if (form.password) payload.password = form.password;
      if (form.radiusSecret) payload.radiusSecret = form.radiusSecret;
      await updateNas(id as string, payload);
      router.push('/rede/nas');
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao salvar NAS');
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`Excluir o NAS "${form.name}"?\n\nEsta ação não pode ser desfeita.`)) return;
    setDeleting(true);
    try {
      await deleteNas(id as string);
      router.push('/rede/nas');
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao excluir NAS');
      setDeleting(false);
    }
  };

  const isMikrotikApi = form.type === 'mikrotik_api';
  const isMikrotikRadius = form.type === 'mikrotik_radius';
  const isRadiusNas = form.type === 'radius_nas';
  const inp = 'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Editar NAS</h1>
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="px-3 py-2 border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950/40 rounded-lg text-sm disabled:opacity-50"
        >
          {deleting ? 'Excluindo...' : 'Excluir'}
        </button>
      </div>
      <form onSubmit={handleSubmit} className="max-w-2xl space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div><label className="block text-sm font-medium mb-1">Nome *</label><input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Tipo *</label><select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className={inp}><option value="mikrotik_api">Mikrotik API</option><option value="mikrotik_radius">Mikrotik RADIUS</option><option value="huawei">Huawei</option><option value="cisco">Cisco</option><option value="juniper">Juniper</option><option value="radius_nas">RADIUS (BRAS/Huawei)</option></select></div>
          <div><label className="block text-sm font-medium mb-1">Host / IP *</label><input required value={form.host} onChange={e => setForm({ ...form, host: e.target.value })} className={inp} /></div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium mb-1">POPs</label>
            <p className="text-xs text-gray-500 mb-2">Selecione um ou mais POPs atendidos por este NAS (Mikrotik ou RADIUS).</p>
            {pops.length === 0 ? (
              <p className="text-xs text-gray-500">Nenhum POP cadastrado.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-gray-200 dark:border-gray-700 p-3">
                {pops.map((pop) => {
                  const id = Number(pop.id);
                  const checked = form.popIds.includes(id);
                  return (
                    <label key={pop.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setForm({
                            ...form,
                            popIds: checked
                              ? form.popIds.filter((x) => x !== id)
                              : [...form.popIds, id],
                          })
                        }
                        className="w-4 h-4 accent-[#DC2626]"
                      />
                      {pop.name}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {isMikrotikApi && <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-gray-200 dark:border-gray-700 pt-4">
          <div><label className="block text-sm font-medium mb-1">Porta</label><input type="number" value={form.port} onChange={e => setForm({ ...form, port: +e.target.value })} className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Usuário</label><input autoComplete="username" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Senha</label><input type="password" autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="Deixe em branco para manter" className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Profile de bloqueio</label><input value={form.blockingProfile} onChange={e => setForm({ ...form, blockingProfile: e.target.value })} className={inp} /></div>
          <div className="md:col-span-2"><label className="block text-sm font-medium mb-1">Pool de bloqueio</label><input value={form.blockingPool} onChange={e => setForm({ ...form, blockingPool: e.target.value })} className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Faixa IP fixo (início)</label><input value={form.fixedIpRangeStart} onChange={e => setForm({ ...form, fixedIpRangeStart: e.target.value })} placeholder="ex: 10.10.0.2" className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Faixa IP fixo (fim)</label><input value={form.fixedIpRangeEnd} onChange={e => setForm({ ...form, fixedIpRangeEnd: e.target.value })} placeholder="ex: 10.10.0.254" className={inp} /></div>
        </div>}

        {isMikrotikRadius && <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-gray-200 dark:border-gray-700 pt-4">
          <div><label className="block text-sm font-medium mb-1">Secret RADIUS</label><input value={form.radiusSecret} onChange={e => setForm({ ...form, radiusSecret: e.target.value })} placeholder="Deixe em branco para manter" className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Porta RADIUS</label><input type="number" value={form.radiusPort} onChange={e => setForm({ ...form, radiusPort: +e.target.value })} className={inp} /></div>
        </div>}

        {isRadiusNas && <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-gray-200 dark:border-gray-700 pt-4">
          <div><label className="block text-sm font-medium mb-1">Secret RADIUS</label><input value={form.radiusSecret} onChange={e => setForm({ ...form, radiusSecret: e.target.value })} placeholder="Deixe em branco para manter" className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Porta RADIUS</label><input type="number" value={form.radiusPort} onChange={e => setForm({ ...form, radiusPort: +e.target.value })} className={inp} /></div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium mb-1">IP de requisicoes do NAS (CoA)</label>
            <input
              value={form.radiusIncomingHost}
              onChange={e => setForm({ ...form, radiusIncomingHost: e.target.value })}
              placeholder="Opcional"
              className={inp}
            />
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Definir apenas se diferente do Host/IP principal (cenarios com NAT)</p>
          </div>
          <div className="md:col-span-2 flex items-start gap-2">
            <input
              id="radiusMacCheckEdit"
              type="checkbox"
              checked={form.radiusMacCheck}
              onChange={e => setForm({ ...form, radiusMacCheck: e.target.checked })}
              className="mt-1"
            />
            <label htmlFor="radiusMacCheckEdit" className="text-sm">
              Verificar MAC (trava automaticamente o equipamento na primeira conexao)
            </label>
          </div>
        </div>}

        {!isMikrotikApi && !isMikrotikRadius && !isRadiusNas && <p className="text-sm text-amber-500 border border-amber-200 dark:border-amber-800 rounded-lg p-3 bg-amber-50 dark:bg-amber-950/30">Integração com {form.type} em desenvolvimento.</p>}

        <div><label className="block text-sm font-medium mb-1">Observações</label><textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2} className={inp} /></div>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={() => router.push('/rede/nas')} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Cancelar</button>
          <button type="submit" disabled={saving} className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2">{saving && <Loader2 size={14} className="animate-spin" />}Salvar</button>
        </div>
      </form>
    </div>
  );
}
