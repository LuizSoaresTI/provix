'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IoCloseOutline,
  IoSearchOutline,
  IoSyncOutline,
  IoTimeOutline,
} from 'react-icons/io5';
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
    return logs.filter(
      (l) =>
        (l.historico || '').toLowerCase().includes(q) ||
        (l.usuario || '').toLowerCase().includes(q) ||
        (l.objeto_relacionado || '').toLowerCase().includes(q),
    );
  }, [logs, search]);

  const formatDate = (value: string) => {
    if (!value) return '—';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '—';
    return parsed.toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' });
  };

  return (
    <section className="provix-table-wrap">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07]">
        <div className="flex items-center gap-2">
          <IoTimeOutline size={17} className="text-gray-600 dark:text-white/70" />
          <h3 className="text-[15px] font-bold text-gray-900 dark:text-white">Histórico</h3>
          <span className="rounded-full bg-[#F5F6F8] px-2.5 py-0.5 text-xs font-semibold text-gray-600 tabular-nums dark:bg-white/[0.08] dark:text-white/75">
            {filtered.length}
          </span>
        </div>

        <div className="relative w-full sm:w-72">
          <IoSearchOutline
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            data-case="preserve"
            placeholder="Buscar no histórico..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-black/[0.08] bg-white py-2 pl-9 pr-8 text-xs text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-black/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/35"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Limpar busca"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 dark:hover:text-white"
            >
              <IoCloseOutline size={15} />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <IoSyncOutline className="animate-spin text-gray-400" size={22} />
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="provix-table min-w-[820px]">
              <thead>
                <tr>
                  <th className="!pl-5">Aplicação</th>
                  <th>Usuário</th>
                  <th>Objeto</th>
                  <th>Histórico</th>
                  <th>Data / Hora</th>
                  <th className="!pr-5">IP</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-sm text-gray-400">
                      Nenhum registro encontrado
                    </td>
                  </tr>
                ) : (
                  filtered.map((log) => (
                    <tr key={log.id}>
                      <td className="!pl-5">
                        <span className="rounded-md bg-[#F5F6F8] px-2 py-0.5 text-[11px] font-semibold uppercase text-gray-600 dark:bg-white/[0.07] dark:text-white/70">
                          {log.application || 'provix'}
                        </span>
                      </td>
                      <td className="text-xs font-semibold text-gray-800 dark:text-white/90">
                        {log.usuario || 'Sistema'}
                      </td>
                      <td>
                        {log.objeto_relacionado ? (
                          <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary-ink">
                            {log.objeto_relacionado}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="max-w-md text-xs leading-relaxed text-gray-700 dark:text-white/80">
                        {log.historico}
                      </td>
                      <td className="whitespace-nowrap text-xs text-gray-500 tabular-nums dark:text-white/55">
                        {formatDate(log.data_hora)}
                      </td>
                      <td className="!pr-5 font-mono text-xs text-gray-400 dark:text-white/45">
                        {log.ip || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {hasMore && !search && (
            <div className="flex justify-center border-t border-black/[0.06] py-3.5 dark:border-white/[0.07]">
              <button
                type="button"
                onClick={() => load(offset, true)}
                disabled={loadingMore}
                className="btn-neutral !px-4 !py-1.5 !text-xs font-semibold disabled:opacity-50"
              >
                {loadingMore ? 'Carregando...' : 'Carregar mais'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
