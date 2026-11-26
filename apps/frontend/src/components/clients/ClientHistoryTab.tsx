'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getActivityLogs } from '@/lib/client-tabs-api';

const PAGE_SIZE = 100;

export default function ClientHistoryTab({ clientId }: { clientId: string }) {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const load = useCallback(
    async (nextOffset: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const r = await getActivityLogs(clientId, PAGE_SIZE, nextOffset);
        const batch = r.data || [];
        setLogs((prev) => (append ? [...prev, ...batch] : batch));
        setHasMore(batch.length >= PAGE_SIZE);
        setOffset(nextOffset + batch.length);
      } catch {
        if (!append) setLogs([]);
        setHasMore(false);
      }
      setLoading(false);
      setLoadingMore(false);
    },
    [clientId],
  );

  useEffect(() => {
    load(0, false);
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) => (l.historico || '').toLowerCase().includes(q));
  }, [logs, search]);

  const formatDate = (value: string) => {
    if (!value) return '—';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '—';
    return parsed.toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' });
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h3 className="font-semibold">Historico</h3>
        <input
          type="text"
          placeholder="Buscar no historico..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-transparent text-sm w-full sm:w-64"
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-gray-400" size={24} />
        </div>
      ) : (
        <>
          <div className="provix-table-wrap overflow-x-auto">
            <table className="provix-table min-w-[900px]">
              <thead>
                <tr>
                  <th>Aplicacao</th>
                  <th>Usuario</th>
                  <th>Objeto Relacionado</th>
                  <th>Historico</th>
                  <th>Data/Hora</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-gray-500">
                      Nenhum registro encontrado
                    </td>
                  </tr>
                ) : (
                  filtered.map((log) => (
                    <tr key={log.id}>
                      <td>{log.application || 'provix'}</td>
                      <td>{log.usuario || 'Sistema'}</td>
                      <td>
                        {log.objeto_relacionado ? (
                          <span className="text-[#DC2626]">{log.objeto_relacionado}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="max-w-md">{log.historico}</td>
                      <td className="whitespace-nowrap">{formatDate(log.data_hora)}</td>
                      <td>{log.ip || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {hasMore && !search && (
            <div className="flex justify-center mt-4">
              <button
                type="button"
                onClick={() => load(offset, true)}
                disabled={loadingMore}
                className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
              >
                {loadingMore ? 'Carregando...' : 'Carregar mais'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
