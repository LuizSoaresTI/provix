'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IoArrowForwardOutline, IoRadioOutline, IoSyncOutline } from 'react-icons/io5';
import api from '@/lib/api';

type Totals = { active: number; online: number; offline: number };

const COLS = 6;

function buildRowDots(count: number, maxRef: number): number {
  if (count <= 0) return 0;
  if (maxRef <= COLS) return Math.min(COLS, count);
  return Math.max(1, Math.min(COLS, Math.round((count / maxRef) * COLS)));
}

export function Tr069EquipmentCard() {
  const [loading, setLoading] = useState(true);
  const [totals, setTotals] = useState<Totals | null>(null);

  useEffect(() => {
    api
      .get<{ totals: Totals }>('/isp/reports/tecnico/tr069')
      .then((response) => setTotals(response.data.totals))
      .catch(() => setTotals(null))
      .finally(() => setLoading(false));
  }, []);

  const active = totals?.active ?? 0;
  const online = totals?.online ?? 0;
  const offline = totals?.offline ?? 0;
  const maxRef = Math.max(active, online, offline, 1);

  const activeDots = buildRowDots(active, maxRef);
  const onlineDots = buildRowDots(online, maxRef);
  const offlineDots = buildRowDots(offline, maxRef);

  return (
    <div className="provix-panel flex h-full flex-col justify-between">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="provix-panel-title text-[13px] font-bold uppercase tracking-wide">
          <IoRadioOutline size={17} className="text-gray-700 dark:text-white/80" />
          <span>Equipamento com TR069</span>
        </div>
        <Link href="/relatorios/tecnico/tr069" className="provix-panel-link">
          <span>Ver relatório</span>
          <IoArrowForwardOutline size={13} />
        </Link>
      </div>

      {loading ? (
        <div className="flex flex-1 items-center justify-center py-8">
          <IoSyncOutline size={22} className="animate-spin text-gray-400" />
        </div>
      ) : !totals ? (
        <p className="py-6 text-center text-sm provix-label">
          Não foi possível consultar o TR-069
        </p>
      ) : (
        <div className="flex flex-1 items-center justify-between gap-4">
          {/* Coluna esquerda: lista de contadores */}
          <div className="min-w-[120px] flex-1 divide-y divide-black/[0.06] dark:divide-white/[0.07]">
            <div className="flex items-center gap-2.5 py-2.5 first:pt-0">
              <span className="h-3.5 w-3.5 flex-shrink-0 rounded-full border-2 border-[#111215] dark:border-white" />
              <span className="text-[13px] font-medium text-gray-800 dark:text-white/90">
                Ativo: <strong className="font-bold tabular-nums">{active}</strong>
              </span>
            </div>

            <Link
              href="/relatorios/tecnico/tr069?status=online"
              className="flex items-center gap-2.5 py-2.5 transition-opacity hover:opacity-80"
            >
              <span className="flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/60">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <span className="text-[13px] font-medium text-gray-800 dark:text-white/90">
                Online: <strong className="font-bold tabular-nums">{online}</strong>
              </span>
            </Link>

            <Link
              href="/relatorios/tecnico/tr069?status=offline"
              className="flex items-center gap-2.5 py-2.5 last:pb-0 transition-opacity hover:opacity-80"
            >
              <span className="flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-950/60">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
              </span>
              <span className="text-[13px] font-medium text-gray-800 dark:text-white/90">
                Offline: <strong className="font-bold tabular-nums">{offline}</strong>
              </span>
            </Link>
          </div>

          {/* Coluna direita: Matriz de pontos (dot-matrix 6x4) */}
          <div
            className="flex flex-shrink-0 flex-col gap-2.5"
            aria-label={`Matriz TR-069: ${active} ativos, ${online} online, ${offline} offline`}
            title={`Ativos: ${active} | Online: ${online} | Offline: ${offline}`}
          >
            {/* Linha 1: Ativos */}
            <div className="grid grid-cols-6 gap-2.5">
              {Array.from({ length: COLS }).map((_, i) => {
                const filled = i < activeDots;
                const featured = filled && i === 0;
                return (
                  <span
                    key={`a-${i}`}
                    className={`h-2.5 w-2.5 rounded-full transition-transform ${
                      featured
                        ? 'bg-[#111215] ring-4 ring-black/[0.08] dark:bg-white dark:ring-white/15'
                        : filled
                          ? 'bg-[#111215] dark:bg-white'
                          : 'bg-gray-200 dark:bg-white/10'
                    }`}
                  />
                );
              })}
            </div>

            {/* Linha 2: Separador neutro da matriz */}
            <div className="grid grid-cols-6 gap-2.5">
              {Array.from({ length: COLS }).map((_, i) => (
                <span
                  key={`n-${i}`}
                  className="h-2.5 w-2.5 rounded-full bg-gray-200/75 dark:bg-white/[0.07]"
                />
              ))}
            </div>

            {/* Linha 3: Online */}
            <div className="grid grid-cols-6 gap-2.5">
              {Array.from({ length: COLS }).map((_, i) => {
                const filled = i < onlineDots;
                const featured = filled && i === Math.min(1, onlineDots - 1);
                return (
                  <span
                    key={`on-${i}`}
                    className={`h-2.5 w-2.5 rounded-full transition-transform ${
                      featured
                        ? 'bg-emerald-500 ring-4 ring-emerald-500/20'
                        : filled
                          ? 'bg-emerald-500'
                          : 'bg-gray-200 dark:bg-white/10'
                    }`}
                  />
                );
              })}
            </div>

            {/* Linha 4: Offline */}
            <div className="grid grid-cols-6 gap-2.5">
              {Array.from({ length: COLS }).map((_, i) => {
                const filled = i < offlineDots;
                const featured = filled && i === 0;
                return (
                  <span
                    key={`off-${i}`}
                    className={`h-2.5 w-2.5 rounded-full transition-transform ${
                      featured
                        ? 'bg-rose-500 ring-4 ring-rose-500/20'
                        : filled
                          ? 'bg-rose-500'
                          : 'bg-gray-200 dark:bg-white/10'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
