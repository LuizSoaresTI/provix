'use client';

import { useMemo, useRef, useState } from 'react';
import { fmtCurrency } from '@/lib/dashboard-utils';

export type DailyRevenuePoint = {
  day: number;
  date: string;
  total: number;
  count: number;
};

type ChartPoint = DailyRevenuePoint & {
  x: number;
  y: number;
};

const VIEWBOX_W = 600;
const VIEWBOX_H = 104;
const PAD_X = 6;
const TOP_Y = 16;
const BOTTOM_Y = 92;

/**
 * Gera uma curva cúbica monotônica (Fritsch-Carlson) para evitar
 * oscilações artificiais ou valores abaixo da linha de base.
 */
function buildMonotonePath(points: ChartPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${VIEWBOX_W - PAD_X} ${points[0].y.toFixed(2)}`;
  }

  const n = points.length;
  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];

  for (let i = 0; i < n - 1; i++) {
    const deltaX = points[i + 1].x - points[i].x || 1;
    const deltaY = points[i + 1].y - points[i].y;
    dx.push(deltaX);
    dy.push(deltaY);
    slopes.push(deltaY / deltaX);
  }

  const tangents = new Array<number>(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (slopes[i - 1] + slopes[i]) / 2;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slopes[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / slopes[i];
      const b = tangents[i + 1] / slopes[i];
      const s = a * a + b * b;
      if (s > 9) {
        const tau = 3 / Math.sqrt(s);
        tangents[i] = tau * a * slopes[i];
        tangents[i + 1] = tau * b * slopes[i];
      }
    }
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const segDx = dx[i] / 3;
    const cp1x = points[i].x + segDx;
    const cp1y = points[i].y + tangents[i] * segDx;
    const cp2x = points[i + 1].x - segDx;
    const cp2y = points[i + 1].y - tangents[i + 1] * segDx;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${points[i + 1].x.toFixed(2)} ${points[i + 1].y.toFixed(2)}`;
  }

  return d;
}

function formatDayShort(dateStr: string, day: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return `Dia ${String(day).padStart(2, '0')}`;
  const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  return `${Number(match[3])} de ${months[monthIdx]}`;
}

export function MonthlyRevenueChart({ data }: { data?: DailyRevenuePoint[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const safeData = useMemo<DailyRevenuePoint[]>(() => {
    if (!Array.isArray(data) || data.length === 0) return [];
    return data.map((item) => ({
      day: Number(item.day) || 1,
      date: String(item.date || ''),
      total: Math.max(0, Number(item.total) || 0),
      count: Math.max(0, Number(item.count) || 0),
    }));
  }, [data]);

  const { points, linePath, areaPath, peakIndex } = useMemo(() => {
    if (safeData.length === 0) {
      return { points: [], linePath: '', areaPath: '', peakIndex: -1 };
    }

    const maxVal = Math.max(...safeData.map((d) => d.total), 0);
    const spanX = VIEWBOX_W - PAD_X * 2;
    const spanY = BOTTOM_Y - TOP_Y;

    const computed: ChartPoint[] = safeData.map((item, idx) => {
      const x =
        safeData.length === 1
          ? PAD_X
          : PAD_X + (idx / (safeData.length - 1)) * spanX;
      const y = maxVal > 0 ? BOTTOM_Y - (item.total / maxVal) * spanY : BOTTOM_Y;
      return { ...item, x, y };
    });

    const line = buildMonotonePath(computed);
    const lastX = computed.length === 1 ? VIEWBOX_W - PAD_X : computed[computed.length - 1].x;
    const area = `${line} L ${lastX.toFixed(2)} ${VIEWBOX_H} L ${computed[0].x.toFixed(2)} ${VIEWBOX_H} Z`;

    let bestIdx = -1;
    let bestVal = 0;
    computed.forEach((p, idx) => {
      if (p.total > bestVal) {
        bestVal = p.total;
        bestIdx = idx;
      }
    });

    return {
      points: computed,
      linePath: line,
      areaPath: area,
      peakIndex: bestIdx,
    };
  }, [safeData]);

  const updateHoverFromClientX = (clientX: number) => {
    if (!containerRef.current || points.length === 0) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;

    const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    if (points.length === 1) {
      setHoverIndex(0);
      return;
    }

    const idx = Math.round(relX * (points.length - 1));
    setHoverIndex(Math.max(0, Math.min(points.length - 1, idx)));
  };

  if (points.length === 0) {
    return (
      <div className="mt-5 flex h-[96px] w-full items-end">
        <div className="h-[2px] w-full rounded-full bg-white/10" />
      </div>
    );
  }

  const lastIndex = points.length - 1;
  const activePoint = hoverIndex !== null ? points[hoverIndex] : null;
  const lastPoint = points[lastIndex];
  const peakPoint =
    peakIndex >= 0 && peakIndex !== lastIndex && points[peakIndex].total > 0
      ? points[peakIndex]
      : null;

  // Posição percentual do toast com clamping para não cortar nas bordas
  const activeLeftPct = activePoint ? (activePoint.x / VIEWBOX_W) * 100 : 0;
  const clampedLeftPct = Math.max(14, Math.min(86, activeLeftPct));
  const activeTopPct = activePoint ? (activePoint.y / VIEWBOX_H) * 100 : 50;

  return (
    <div
      ref={containerRef}
      onMouseMove={(e) => updateHoverFromClientX(e.clientX)}
      onMouseLeave={() => setHoverIndex(null)}
      onTouchStart={(e) => {
        if (e.touches[0]) updateHoverFromClientX(e.touches[0].clientX);
      }}
      onTouchMove={(e) => {
        if (e.touches[0]) updateHoverFromClientX(e.touches[0].clientX);
      }}
      onTouchEnd={() => setHoverIndex(null)}
      className="relative mt-5 h-[96px] w-full select-none cursor-crosshair"
      role="img"
      aria-label="Gráfico de receita diária do mês"
    >
      {/* Toast flutuante ao passar o mouse */}
      {activePoint && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full transition-[left,top] duration-75"
          style={{
            left: `${clampedLeftPct}%`,
            top: `${Math.max(14, activeTopPct - 8)}%`,
          }}
        >
          <div className="whitespace-nowrap rounded-xl border border-white/15 bg-[#1C1E24]/95 px-3 py-1.5 text-left shadow-xl backdrop-blur-sm">
            <div className="text-[10px] font-medium text-white/55">
              {formatDayShort(activePoint.date, activePoint.day)}
            </div>
            <div className="text-xs font-bold text-white tabular-nums">
              {fmtCurrency(activePoint.total)}
            </div>
            <div className="text-[10px] text-primary-ink">
              {activePoint.count === 0
                ? 'Sem pagamentos'
                : activePoint.count === 1
                  ? '1 pagamento'
                  : `${activePoint.count} pagamentos`}
            </div>
          </div>
        </div>
      )}

      <svg
        viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
        preserveAspectRatio="none"
        className="h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id="monthlyHeroCurveFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path d={areaPath} fill="url(#monthlyHeroCurveFill)" />
        <path
          d={linePath}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Guia vertical sutil durante o hover */}
        {activePoint && (
          <line
            x1={activePoint.x}
            y1={TOP_Y - 6}
            x2={activePoint.x}
            y2={VIEWBOX_H}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        {/* Apenas 1 marcador discreto de pico (se houver e não estiver em hover) */}
        {!activePoint && peakPoint && (
          <circle
            cx={peakPoint.x}
            cy={peakPoint.y}
            r="3"
            fill="var(--primary)"
            stroke="#111215"
            strokeWidth="1.5"
          />
        )}

        {/* Marcador discreto do dia atual quando sem hover */}
        {!activePoint && (
          <>
            <circle cx={lastPoint.x} cy={lastPoint.y} r="8" fill="var(--primary)" fillOpacity="0.22" />
            <circle cx={lastPoint.x} cy={lastPoint.y} r="4" fill="var(--primary)" />
          </>
        )}

        {/* Marcador focal no dia sob o cursor */}
        {activePoint && (
          <>
            <circle cx={activePoint.x} cy={activePoint.y} r="9" fill="var(--primary)" fillOpacity="0.25" />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4.5"
              fill="#FFFFFF"
              stroke="var(--primary)"
              strokeWidth="2.2"
            />
          </>
        )}
      </svg>
    </div>
  );
}
