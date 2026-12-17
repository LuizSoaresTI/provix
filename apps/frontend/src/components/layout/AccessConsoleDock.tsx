'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  IoArrowForwardOutline,
  IoCloseOutline,
  IoContractOutline,
  IoExpandOutline,
  IoRemoveOutline,
  IoSearchOutline,
  IoSyncOutline,
  IoTerminalOutline,
} from 'react-icons/io5';
import { getAccessLogsRecent } from '@/lib/isp-api';
import { formatAccessLogDate } from '@/lib/access-logs-utils';
import { initials } from '@/lib/dashboard-utils';
import AccessLogActionBadge from '@/components/access-logs/AccessLogActionBadge';

export type AccessConsoleMode = 'closed' | 'minimized' | 'expanded';

type AccessLogRow = {
  id?: number | string;
  user_name?: string;
  action: string;
  created_at: string;
};

type FilterType = 'all' | 'login_ok' | 'logout' | 'login_failed';

function formatShortTime(value?: string): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function firstName(name?: string): string {
  if (!name) return 'Sistema';
  const part = name.trim().split(/\s+/)[0] || name;
  return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
}

export default function AccessConsoleDock({
  mode,
  onChangeMode,
}: {
  mode: AccessConsoleMode;
  onChangeMode: (next: AccessConsoleMode) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [logs, setLogs] = useState<AccessLogRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<FilterType>('all');
  const [search, setSearch] = useState('');
  const [large, setLarge] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const fetchLogs = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const { data } = await getAccessLogsRecent(25);
      setLogs(Array.isArray(data) ? data : []);
    } catch {
      // mantém histórico anterior em caso de falha transitória
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode === 'closed') return;
    fetchLogs(logs.length === 0);
    const timer = window.setInterval(() => fetchLogs(false), 15000);
    return () => window.clearInterval(timer);
  }, [mode, fetchLogs, logs.length]);

  const hasFailed = useMemo(
    () => logs.some((l) => l.action === 'login_failed'),
    [logs],
  );

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((row) => {
      if (filter !== 'all' && row.action !== filter) return false;
      if (q) {
        const user = (row.user_name || '').toLowerCase();
        const date = formatAccessLogDate(row.created_at).toLowerCase();
        if (!user.includes(q) && !date.includes(q)) return false;
      }
      return true;
    });
  }, [logs, filter, search]);

  if (!mounted || mode === 'closed') return null;

  const latest = logs[0];

  return createPortal(
    <div className="fixed bottom-4 right-4 z-[9990] sm:bottom-5 sm:right-5">
      {mode === 'minimized' ? (
        /* 02 | MODO MINIMIZADO (FLOATING DOCK PILL) */
        <div className="flex items-center gap-3 rounded-full border border-white/10 bg-[#111215] py-2 pl-4 pr-2.5 text-white shadow-[0_14px_34px_rgba(0,0,0,0.28)]">
          <button
            type="button"
            onClick={() => onChangeMode('expanded')}
            className="flex items-center gap-2.5 text-left"
          >
            <IoTerminalOutline size={15} className="flex-shrink-0 text-white/85" />
            <span className="text-xs font-semibold tracking-tight text-white">
              Console de Acessos
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Ao vivo
            </span>
            {latest && (
              <span className="hidden items-center gap-1.5 text-[11px] text-white/55 sm:inline-flex">
                <span>·</span>
                <span>
                  Último: {firstName(latest.user_name)} {formatShortTime(latest.created_at)}
                </span>
              </span>
            )}
          </button>

          <div className="flex items-center gap-0.5 border-l border-white/10 pl-1.5">
            <button
              type="button"
              onClick={() => onChangeMode('expanded')}
              className="flex h-7 w-7 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Expandir console de acessos"
              title="Expandir"
            >
              <IoExpandOutline size={14} />
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('closed')}
              className="flex h-7 w-7 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Fechar console de acessos"
              title="Fechar"
            >
              <IoCloseOutline size={15} />
            </button>
          </div>
        </div>
      ) : (
        /* 03 | MODO EXPANDIDO (CONSOLE FLUTUANTE) */
        <section
          role="dialog"
          aria-label="Console de Acessos"
          className={`flex flex-col overflow-hidden rounded-[20px] border border-black/10 bg-white shadow-[0_24px_60px_rgba(15,23,42,0.22)] transition-[width] duration-200 dark:border-white/10 dark:bg-[#15171C] ${
            large
              ? 'w-[min(680px,calc(100vw-24px))]'
              : 'w-[min(540px,calc(100vw-24px))]'
          }`}
        >
          {/* Cabeçalho preto fosco */}
          <div className="flex items-center justify-between gap-3 bg-[#111215] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <IoTerminalOutline size={16} className="text-white/85" />
              <span className="text-[13px] font-semibold tracking-tight">
                Console de Acessos
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Ao vivo
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeMode('minimized')}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-white/65 transition-colors hover:bg-white/10 hover:text-white"
                aria-label="Minimizar console"
                title="Minimizar"
              >
                <IoRemoveOutline size={16} />
              </button>
              <button
                type="button"
                onClick={() => setLarge((v) => !v)}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-white/65 transition-colors hover:bg-white/10 hover:text-white"
                aria-label={large ? 'Reduzir tamanho' : 'Ampliar tamanho'}
                title={large ? 'Reduzir' : 'Ampliar'}
              >
                {large ? <IoContractOutline size={14} /> : <IoExpandOutline size={14} />}
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('closed')}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-white/65 transition-colors hover:bg-white/10 hover:text-white"
                aria-label="Fechar console"
                title="Fechar"
              >
                <IoCloseOutline size={16} />
              </button>
            </div>
          </div>

          {/* Filtros rápidos + busca */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.08]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Todos (${logs.length})` },
                  { id: 'login_ok', label: 'Login OK' },
                  { id: 'logout', label: 'Logout' },
                  ...(hasFailed ? [{ id: 'login_failed', label: 'Falhou' }] : []),
                ] as Array<{ id: FilterType; label: string }>
              ).map((item) => {
                const active = filter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-[#111215] text-white dark:bg-white dark:text-[#111215]'
                        : 'border border-black/[0.08] bg-white text-gray-600 hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/75 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-[175px]">
              <IoSearchOutline
                size={14}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar histórico"
                className="w-full rounded-xl border border-black/[0.08] bg-[#F9FAFB] py-1.5 pl-8 pr-2.5 text-xs text-gray-800 outline-none transition-colors placeholder:text-gray-400 focus:border-black/20 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/35"
              />
            </div>
          </div>

          {/* Lista cronológica com scroll invisível */}
          <div
            className={`no-scrollbar overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.06] ${
              large ? 'max-h-[420px]' : 'max-h-[290px]'
            }`}
          >
            {loading && logs.length === 0 ? (
              <div className="flex items-center justify-center py-10">
                <IoSyncOutline size={20} className="animate-spin text-gray-400" />
              </div>
            ) : filteredLogs.length === 0 ? (
              <p className="py-10 text-center text-xs text-gray-400 dark:text-white/40">
                Nenhum registro de acesso encontrado
              </p>
            ) : (
              filteredLogs.map((row, index) => (
                <div
                  key={`${row.id ?? index}-${row.created_at}`}
                  className="grid grid-cols-12 items-center gap-2 px-4 py-2.5 transition-colors hover:bg-[#F9FAFB] dark:hover:bg-white/[0.03]"
                >
                  <div className="col-span-6 flex min-w-0 items-center gap-2.5">
                    <span className="provix-avatar-sm !h-7 !w-7 !text-[10px]">
                      {initials(row.user_name || '?')}
                    </span>
                    <span className="truncate text-xs font-semibold uppercase text-gray-800 dark:text-white/90">
                      {row.user_name || '—'}
                    </span>
                  </div>

                  <div className="col-span-3 flex justify-center">
                    <AccessLogActionBadge action={row.action} />
                  </div>

                  <div className="col-span-3 whitespace-nowrap text-right text-[11px] font-medium text-gray-500 tabular-nums dark:text-white/50">
                    {formatAccessLogDate(row.created_at)}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Rodapé */}
          <div className="flex items-center justify-between border-t border-black/[0.06] bg-[#FAFAFB] px-4 py-2.5 text-[11px] text-gray-400 dark:border-white/[0.08] dark:bg-white/[0.02] dark:text-white/45">
            <span>Atualizado em tempo real · 15s</span>
            <Link
              href="/configuracoes/logs-acesso"
              onClick={() => onChangeMode('minimized')}
              className="inline-flex items-center gap-1 font-semibold text-gray-800 transition-colors hover:text-primary-ink dark:text-white/85"
            >
              <span>Ver todos</span>
              <IoArrowForwardOutline size={12} />
            </Link>
          </div>
        </section>
      )}
    </div>,
    document.body,
  );
}
