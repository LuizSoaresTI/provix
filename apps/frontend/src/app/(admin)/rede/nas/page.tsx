'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Server, RefreshCw, Wifi, Pencil, Trash2, Loader2 } from 'lucide-react';
import { getNasList, testNasConnection, getNasStatus, syncNasPlans, deleteNas } from '@/lib/network-api';
import { StatusBadge } from '@/components/ui/StatusBadge';

const typeLabels: Record<string, string> = {
  mikrotik_api: 'Mikrotik API',
  mikrotik_radius: 'Mikrotik RADIUS',
  huawei: 'Huawei',
  cisco: 'Cisco',
  juniper: 'Juniper',
  radius_nas: 'RADIUS (BRAS/Huawei)',
};

type NasRow = {
  id: string;
  name: string;
  type: string;
  host: string;
  port: number;
  pop_name?: string;
  last_check_status?: string | null;
};

export default function NasListPage() {
  const router = useRouter();
  const [nasList, setNasList] = useState<NasRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusById, setStatusById] = useState<
    Record<string, { status: string; detail?: string; checking?: boolean }>
  >({});

  const refreshRadiusStatuses = useCallback(async (list: NasRow[]) => {
    const radiusRows = list.filter((n) => n.type === 'radius_nas');
    if (!radiusRows.length) return;

    setStatusById((prev) => {
      const next = { ...prev };
      for (const n of radiusRows) {
        next[n.id] = { status: prev[n.id]?.status || n.last_check_status || 'offline', checking: true, detail: prev[n.id]?.detail };
      }
      return next;
    });

    await Promise.all(
      radiusRows.map(async (n) => {
        try {
          const { data } = await getNasStatus(n.id);
          setStatusById((prev) => ({
            ...prev,
            [n.id]: {
              status: data.online ? 'online' : 'offline',
              detail: data.detail || data.message,
              checking: false,
            },
          }));
        } catch (err: any) {
          setStatusById((prev) => ({
            ...prev,
            [n.id]: {
              status: 'offline',
              detail: err.response?.data?.message || 'Falha ao verificar status',
              checking: false,
            },
          }));
        }
      }),
    );
  }, []);

  const fetch = useCallback(() => {
    setLoading(true);
    getNasList()
      .then((r) => {
        const list = Array.isArray(r.data) ? r.data : [];
        setNasList(list);
        void refreshRadiusStatuses(list);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [refreshRadiusStatuses]);

  useEffect(() => {
    fetch();
  }, [fetch]);

  const handleTest = async (nas: NasRow) => {
    if (nas.type === 'radius_nas') {
      setStatusById((prev) => ({
        ...prev,
        [nas.id]: { ...prev[nas.id], status: prev[nas.id]?.status || 'offline', checking: true },
      }));
      try {
        const { data } = await getNasStatus(nas.id);
        setStatusById((prev) => ({
          ...prev,
          [nas.id]: {
            status: data.online ? 'online' : 'offline',
            detail: data.detail || data.message,
            checking: false,
          },
        }));
        alert(
          data.online
            ? `Online — ${data.detail || data.message}`
            : `Offline — ${data.detail || data.message}`,
        );
      } catch (err: any) {
        setStatusById((prev) => ({
          ...prev,
          [nas.id]: {
            status: 'offline',
            detail: err.response?.data?.message || 'Erro no teste',
            checking: false,
          },
        }));
        alert(err.response?.data?.message || 'Erro ao testar NAS RADIUS');
      }
      return;
    }

    const r = await testNasConnection(nas.id);
    alert(r.data.success ? `OK ${r.data.message} — ${r.data.identity}` : `Erro ${r.data.message}`);
    fetch();
  };

  const handleSync = async (id: string) => {
    const r = await syncNasPlans(id);
    alert(`${r.data.synced} plano(s) sincronizado(s)`);
    fetch();
  };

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

  const renderStatus = (nas: NasRow) => {
    if (nas.type === 'radius_nas') {
      const st = statusById[nas.id];
      if (st?.checking) {
        return (
          <span className="inline-flex items-center gap-1 text-gray-500 text-xs">
            <Loader2 size={12} className="animate-spin" /> Verificando...
          </span>
        );
      }
      return (
        <span className="inline-flex flex-col gap-0.5" title={st?.detail || ''}>
          <StatusBadge status={st?.status || nas.last_check_status || 'offline'} />
          {st?.detail && st.status === 'offline' ? (
            <span className="text-[10px] text-gray-500 max-w-[160px] truncate">{st.detail}</span>
          ) : null}
        </span>
      );
    }
    return <StatusBadge status={nas.last_check_status || 'offline'} />;
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">NAS</h1>
        <button
          onClick={() => router.push('/rede/nas/novo')}
          className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium"
        >
          <Plus size={16} />
          Novo NAS
        </button>
      </div>
      <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-800">
              <th className="text-left p-3 font-medium text-gray-500">Nome</th>
              <th className="text-left p-3 font-medium text-gray-500">Tipo</th>
              <th className="text-left p-3 font-medium text-gray-500">POP</th>
              <th className="text-left p-3 font-medium text-gray-500">Host</th>
              <th className="text-left p-3 font-medium text-gray-500">Status</th>
              <th className="text-left p-3 font-medium text-gray-500">Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="p-4">
                  <div className="h-4 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"></div>
                </td>
              </tr>
            ) : nasList.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-gray-500">
                  <Server size={40} className="mx-auto mb-2 opacity-50" />
                  Nenhum NAS cadastrado
                </td>
              </tr>
            ) : (
              nasList.map((nas) => (
                <tr
                  key={nas.id}
                  className="border-b border-gray-100 dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50"
                >
                  <td className="p-3 font-medium">
                    <button
                      onClick={() => router.push(`/rede/nas/${nas.id}`)}
                      className="text-primary hover:underline"
                    >
                      {nas.name}
                    </button>
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded text-xs bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300">
                      {typeLabels[nas.type] || nas.type}
                    </span>
                  </td>
                  <td className="p-3 text-gray-500">{nas.pop_name || '-'}</td>
                  <td className="p-3 font-mono text-xs">
                    {nas.host}
                    {nas.type === 'radius_nas' ? '' : `:${nas.port}`}
                  </td>
                  <td className="p-3">{renderStatus(nas)}</td>
                  <td className="p-3 flex gap-1">
                    {(nas.type === 'mikrotik_api' || nas.type === 'radius_nas') && (
                      <button
                        onClick={() => handleTest(nas)}
                        className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                        title={nas.type === 'radius_nas' ? 'Status via FreeRADIUS (sessoes)' : 'Testar'}
                      >
                        <Wifi size={14} />
                      </button>
                    )}
                    {nas.type === 'mikrotik_api' && (
                      <button
                        onClick={() => handleSync(nas.id)}
                        className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                        title="Sincronizar"
                      >
                        <RefreshCw size={14} />
                      </button>
                    )}
                    <button
                      onClick={() => router.push(`/rede/nas/${nas.id}/editar`)}
                      className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                      title="Editar"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => handleDelete(nas)}
                      disabled={deletingId === nas.id}
                      className="p-1 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 rounded disabled:opacity-50"
                      title="Excluir"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
