'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IoArrowForwardOutline, IoSyncOutline } from 'react-icons/io5';
import { getDashboardNasConnections } from '@/lib/isp-api';

type NasRow = {
  nas_id: number;
  nas_name: string;
  total_active: number;
  online: number;
  offline: number;
  suspended: number;
  cancelled: number;
};

type NasConnectionsData = {
  nas: NasRow[];
  totals: {
    total_active: number;
    online: number;
    offline: number;
    suspended: number;
    cancelled: number;
  };
};

const emptyTotals = {
  total_active: 0,
  online: 0,
  offline: 0,
  suspended: 0,
  cancelled: 0,
};

function formatInt(value: number) {
  return new Intl.NumberFormat('pt-BR').format(value);
}

function formatPct(online: number, totalActive: number): string {
  if (totalActive <= 0) return '0%';
  const raw = (online / totalActive) * 100;
  if (raw >= 99.95) return '100%';
  return `${raw.toFixed(1).replace('.', ',')}%`;
}

function uptimeBadgeClass(pct: number): string {
  if (pct >= 95) {
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400';
  }
  if (pct >= 85) {
    return 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400';
  }
  return 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400';
}

function MiniHealthMatrix({
  online,
  offline,
  suspended,
}: {
  online: number;
  offline: number;
  suspended: number;
}) {
  const total = online + offline + suspended;
  const cells = 9;
  const onCount = total > 0 ? Math.round((online / total) * cells) : 0;
  const offCount =
    offline > 0 ? Math.max(1, Math.min(cells - onCount, Math.round((offline / total) * cells))) : 0;
  const suspCount =
    suspended > 0 && onCount + offCount < cells
      ? Math.max(1, Math.min(cells - onCount - offCount, Math.round((suspended / total) * cells)))
      : 0;

  return (
    <div className="grid flex-shrink-0 grid-cols-3 gap-[3px]" aria-hidden="true">
      {Array.from({ length: cells }).map((_, idx) => {
        let colorClass = 'bg-gray-200 dark:bg-white/15';
        if (idx < offCount) colorClass = 'bg-rose-500';
        else if (idx < offCount + suspCount) colorClass = 'bg-amber-400';
        else if (idx < offCount + suspCount + onCount) colorClass = 'bg-emerald-500';
        return <span key={idx} className={`h-[3px] w-[3px] rounded-full ${colorClass}`} />;
      })}
    </div>
  );
}

export function NasConnectionsWidget() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<NasConnectionsData | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = (initial: boolean) => {
      if (initial) setLoading(true);
      getDashboardNasConnections()
        .then((r) => {
          if (!cancelled) setData(r.data);
        })
        .catch(() => {
          if (initial && !cancelled) setData(null);
        })
        .finally(() => {
          if (initial && !cancelled) setLoading(false);
        });
    };

    load(true);
    const timer = window.setInterval(() => load(false), 30000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const totals = data?.totals ?? emptyTotals;
  const rows = data?.nas ?? [];

  const overallPct =
    totals.total_active > 0
      ? Math.max(0, Math.min(100, (totals.online / totals.total_active) * 100))
      : 0;

  const radialRadius = 46;
  const radialCircumference = 2 * Math.PI * radialRadius;
  const maxArc = radialCircumference * 0.95;
  const radialOffset = radialCircumference - (overallPct / 100) * maxArc;

  return (
    <div className="provix-panel flex h-full flex-col justify-between">
      {/* Cabeçalho */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[15px] font-bold text-gray-900 dark:text-white">
            Clientes por NAS
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            30s
          </span>
        </div>

        <Link href="/relatorios/tecnico/clientes-conectados" className="provix-panel-link">
          <span>Ver relatório</span>
          <IoArrowForwardOutline size={13} />
        </Link>
      </div>

      {loading ? (
        <div className="flex flex-1 items-center justify-center py-12">
          <IoSyncOutline size={22} className="animate-spin text-gray-400" />
        </div>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-sm provix-label">Nenhum NAS ativo cadastrado</p>
      ) : (
        <div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-12">
          {/* Painel escuro lateral — Online em tempo real */}
          <div className="flex flex-col justify-between rounded-[18px] border border-white/[0.08] bg-[#111215] p-5 text-white md:col-span-4">
            <div>
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/55">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>Online em tempo real</span>
              </div>
              <div className="mt-2.5 text-[34px] font-bold leading-none tracking-tight text-white tabular-nums">
                {formatInt(totals.online)}
              </div>
              <div className="mt-1.5 text-xs font-medium text-white/45">
                de {formatInt(totals.total_active)} ativos
              </div>
            </div>

            {/* Medidor radial verde */}
            <div className="my-5 flex items-center justify-center">
              <div className="relative flex h-[120px] w-[120px] items-center justify-center">
                <svg viewBox="0 0 112 112" className="h-full w-full -rotate-[80deg]">
                  <circle
                    cx="56"
                    cy="56"
                    r={radialRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="9.5"
                  />
                  <circle
                    cx="56"
                    cy="56"
                    r={radialRadius}
                    fill="none"
                    stroke="#22C55E"
                    strokeWidth="9.5"
                    strokeLinecap="round"
                    strokeDasharray={radialCircumference}
                    strokeDashoffset={radialOffset}
                    className="transition-all duration-700 ease-out"
                  />
                </svg>
                <span className="absolute text-[21px] font-bold tracking-tight text-white tabular-nums">
                  {formatPct(totals.online, totals.total_active)}
                </span>
              </div>
            </div>

            {/* Resumo Offline / Suspensos / Cancelados */}
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-2 text-white/75">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                  Offline
                </span>
                <span className="font-semibold text-white tabular-nums">
                  {formatInt(totals.offline)}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-2 text-white/75">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  Suspensos
                </span>
                <span className="font-semibold text-white tabular-nums">
                  {formatInt(totals.suspended)}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-2 text-white/75">
                  <span className="h-1.5 w-1.5 rounded-full bg-gray-400" />
                  Cancelados
                </span>
                <span className="font-semibold text-white tabular-nums">
                  {formatInt(totals.cancelled)}
                </span>
              </div>
            </div>
          </div>

          {/* Tabela de Servidores NAS com scroll invisível */}
          <div className="flex min-w-0 flex-col justify-between md:col-span-8">
            <div className="flex flex-1 flex-col overflow-hidden rounded-[18px] border border-black/[0.07] bg-white dark:border-white/10 dark:bg-white/[0.02]">
              <div className="overflow-x-auto no-scrollbar">
                <div className="min-w-[520px]">
                  {/* Cabeçalho fixo */}
                  <div className="grid grid-cols-12 items-center gap-2 border-b border-black/[0.06] px-4 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:border-white/[0.07] dark:text-white/40">
                    <div className="col-span-4">Servidor NAS</div>
                    <div className="col-span-3">Saúde / Distribuição</div>
                    <div className="col-span-3">Status (On / Off / Susp / Canc)</div>
                    <div className="col-span-2 text-right">Uptime</div>
                  </div>

                  {/* Lista rolável com scroll invisível (sem barra lateral) */}
                  <div className="no-scrollbar max-h-[288px] overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    {rows.map((row) => {
                      const totalSum = row.online + row.offline + row.suspended + row.cancelled;
                      const uptimePct =
                        row.total_active > 0
                          ? Math.round((row.online / row.total_active) * 100)
                          : 0;

                      const pOnline = totalSum > 0 ? (row.online / totalSum) * 100 : 0;
                      const pOffline = totalSum > 0 ? (row.offline / totalSum) * 100 : 0;
                      const pSuspended = totalSum > 0 ? (row.suspended / totalSum) * 100 : 0;
                      const pCancelled = totalSum > 0 ? (row.cancelled / totalSum) * 100 : 0;

                      return (
                        <div
                          key={row.nas_id}
                          className="grid grid-cols-12 items-center gap-2 px-4 py-3.5 transition-colors hover:bg-[#F9FAFB]/80 dark:hover:bg-white/[0.03]"
                        >
                          {/* Servidor NAS */}
                          <div className="col-span-4 min-w-0 pr-2">
                            <div
                              className="truncate text-xs font-bold uppercase tracking-wide text-gray-900 dark:text-white"
                              title={row.nas_name}
                            >
                              {row.nas_name}
                            </div>
                            <div className="mt-0.5 text-[11px] font-medium text-gray-400 tabular-nums dark:text-white/45">
                              ({formatInt(row.total_active)} ativos)
                            </div>
                          </div>

                          {/* Saúde / Distribuição */}
                          <div className="col-span-3 flex items-center gap-2 pr-2">
                            <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10">
                              {pOnline > 0 && (
                                <div
                                  className="h-full bg-emerald-500"
                                  style={{ width: `${Math.max(pOnline, 4)}%` }}
                                  title={`Online: ${row.online}`}
                                />
                              )}
                              {pOffline > 0 && (
                                <div
                                  className="h-full border-l border-white bg-rose-500 dark:border-[#15171C]"
                                  style={{ width: `${Math.max(pOffline, 4)}%` }}
                                  title={`Offline: ${row.offline}`}
                                />
                              )}
                              {pSuspended > 0 && (
                                <div
                                  className="h-full border-l border-white bg-amber-400 dark:border-[#15171C]"
                                  style={{ width: `${Math.max(pSuspended, 4)}%` }}
                                  title={`Suspensos: ${row.suspended}`}
                                />
                              )}
                              {pCancelled > 0 && (
                                <div
                                  className="h-full border-l border-white bg-gray-400 dark:border-[#15171C]"
                                  style={{ width: `${Math.max(pCancelled, 4)}%` }}
                                  title={`Cancelados: ${row.cancelled}`}
                                />
                              )}
                            </div>

                            <MiniHealthMatrix
                              online={row.online}
                              offline={row.offline}
                              suspended={row.suspended}
                            />
                          </div>

                          {/* Status numérico compacto */}
                          <div
                            className="col-span-3 whitespace-nowrap text-xs font-medium text-gray-800 tabular-nums dark:text-white/85"
                            title={`Online: ${row.online} | Offline: ${row.offline} | Suspensos: ${row.suspended} | Cancelados: ${row.cancelled}`}
                          >
                            <span>{row.online}</span>
                            <span className="mx-1 text-gray-300 dark:text-white/25">/</span>
                            <span>{row.offline}</span>
                            <span className="mx-1 text-gray-300 dark:text-white/25">/</span>
                            <span>{row.suspended}</span>
                            <span className="mx-1 text-gray-300 dark:text-white/25">/</span>
                            <span>{row.cancelled}</span>
                          </div>

                          {/* Uptime */}
                          <div className="col-span-2 flex justify-end">
                            <span
                              className={`rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${uptimeBadgeClass(
                                uptimePct,
                              )}`}
                            >
                              {uptimePct}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-gray-400 dark:text-white/40">
              Ativos: contratos ativos com PPPoE. Online: sessão aberta em tempo real. Atualiza a cada 30s.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
