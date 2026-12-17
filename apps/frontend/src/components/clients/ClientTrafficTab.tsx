'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IoArrowDownOutline,
  IoArrowUpOutline,
  IoDocumentTextOutline,
  IoDownloadOutline,
  IoSearchOutline,
  IoSwapVerticalOutline,
  IoSyncOutline,
  IoTimeOutline,
} from 'react-icons/io5';
import { getClientTrafficStatement } from '@/lib/isp-api';

type ContractOpt = {
  id: number;
  label: string;
  plan_name?: string | null;
  status?: string;
  pppoe_username?: string | null;
};

type SessionRow = {
  id: number;
  date: string;
  ip_address?: string | null;
  ipv6_prefix?: string | null;
  ipv6_pd?: string | null;
  mac_address?: string | null;
  connected_display: string;
  disconnected_display: string;
  duration_formatted: string;
  bytes_in_formatted: string;
  bytes_out_formatted: string;
  bytes_total_formatted: string;
  is_active: boolean;
};

type Totals = {
  connected_formatted: string;
  disconnected_formatted: string;
  bytes_in_formatted: string;
  bytes_out_formatted: string;
  bytes_total_formatted: string;
};

type Props = {
  clientId: string;
  clientName: string;
  contracts: Array<{
    id: string | number;
    plan_name?: string;
    pppoe_username?: string;
    status?: string;
    mac_address?: string;
    ip_address?: string;
  }>;
};

type SortKey = 'date' | 'connected' | 'download' | 'upload' | 'total' | 'status';

function monthBounds() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  const toLocal = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${y}-${m}-${day}T${hh}:${mi}:${ss}`;
  };
  return { from: toLocal(start), to: toLocal(end) };
}

function toApiDate(value: string) {
  if (!value) return value;
  return value.includes('T') ? value.replace('T', ' ') : value;
}

/** Converte strings formatadas ("830.7 MB", "1.7 GB", "420 KB") em MB para gráfico e ordenação. */
function parseFormattedToMb(formatted?: string | null): number {
  if (!formatted) return 0;
  const match = String(formatted)
    .trim()
    .replace(',', '.')
    .match(/^([\d.]+)\s*(B|KB|MB|GB|TB)?/i);
  if (!match) return 0;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return 0;
  const unit = (match[2] || 'B').toUpperCase();
  switch (unit) {
    case 'TB':
      return value * 1024 * 1024;
    case 'GB':
      return value * 1024;
    case 'MB':
      return value;
    case 'KB':
      return value / 1024;
    default:
      return value / (1024 * 1024);
  }
}

function formatMbHuman(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(mb * 1024)} KB`;
}

function parseBrDate(dateStr?: string | null): number {
  if (!dateStr) return 0;
  const m = String(dateStr).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return 0;
  return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime();
}

/** Gera path suave (Catmull-Rom / monotone cubic simplificado) para o mini gráfico diário. */
function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export default function ClientTrafficTab({ clientId, clientName, contracts }: Props) {
  const bounds = useMemo(() => monthBounds(), []);
  const [contractId, setContractId] = useState(contracts[0] ? String(contracts[0].id) : '');
  const [dateFrom, setDateFrom] = useState(bounds.from);
  const [dateTo, setDateTo] = useState(bounds.to);
  const [starttimeOnly, setStarttimeOnly] = useState(true);
  const [showOffline, setShowOffline] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [contractOptions, setContractOptions] = useState<ContractOpt[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);

  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!contractId && contracts[0]) setContractId(String(contracts[0].id));
  }, [contracts, contractId]);

  const load = useCallback(async () => {
    if (!contractId) {
      setError('Selecione um contrato/serviço');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data } = await getClientTrafficStatement(clientId, {
        contract_id: contractId,
        date_from: toApiDate(dateFrom),
        date_to: toApiDate(dateTo),
        starttime_only: starttimeOnly,
        show_offline: showOffline,
      });
      setContractOptions(Array.isArray(data?.contracts) ? data.contracts : []);
      setSessions(Array.isArray(data?.sessions) ? data.sessions : []);
      setTotals(data?.totals || null);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Erro ao consultar extrato de tráfego');
      setSessions([]);
      setTotals(null);
    } finally {
      setLoading(false);
    }
  }, [clientId, contractId, dateFrom, dateTo, starttimeOnly, showOffline]);

  useEffect(() => {
    if (contractId) load();
    // carga inicial do mês corrente
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, contractId]);

  const handlePrint = () => {
    window.print();
  };

  const handleExcel = () => {
    const header = [
      'Data',
      'IP',
      'IPv6 Prefix',
      'IPv6 PD',
      'MAC',
      'Conectou',
      'Desconectou',
      'Tempo',
      'Download',
      'Upload',
      'Total',
      'Status',
    ];
    const lines = sessions.map((r) =>
      [
        r.date,
        r.ip_address || '',
        r.ipv6_prefix || '',
        r.ipv6_pd || '',
        r.mac_address || '',
        r.connected_display,
        r.is_active ? 'Em andamento' : r.disconnected_display,
        r.duration_formatted,
        r.bytes_in_formatted,
        r.bytes_out_formatted,
        r.bytes_total_formatted,
        r.is_active ? 'Conectado' : 'Encerrado',
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(';'),
    );
    const csv = ['\uFEFF' + header.join(';'), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `extrato-trafego-cliente-${clientId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectOptions =
    contractOptions.length > 0
      ? contractOptions
      : contracts.map((c) => ({
          id: Number(c.id),
          label: `Contrato: ${c.id}, Login: ${c.pppoe_username || '—'}, MAC: ${c.mac_address || '—'}, IP: ${c.ip_address || '—'}`,
        }));

  // Consumo diário real agrupado por data para o mini gráfico
  const dailySeries = useMemo(() => {
    const map = new Map<string, { date: string; ts: number; downloadMb: number; uploadMb: number }>();
    sessions.forEach((s) => {
      const key = s.date || '—';
      const cur = map.get(key) || {
        date: key,
        ts: parseBrDate(key),
        downloadMb: 0,
        uploadMb: 0,
      };
      cur.downloadMb += parseFormattedToMb(s.bytes_in_formatted);
      cur.uploadMb += parseFormattedToMb(s.bytes_out_formatted);
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) => a.ts - b.ts);
  }, [sessions]);

  const chartGeometry = useMemo(() => {
    const width = 280;
    const height = 44;
    const padX = 4;
    const padY = 6;
    if (dailySeries.length === 0) {
      return { width, height, dlPath: '', dlArea: '', ulPath: '', dlPoints: [], ulPoints: [] };
    }
    const maxVal = Math.max(
      1,
      ...dailySeries.map((d) => Math.max(d.downloadMb, d.uploadMb)),
    );
    const stepX =
      dailySeries.length > 1 ? (width - padX * 2) / (dailySeries.length - 1) : 0;

    const dlPoints = dailySeries.map((d, i) => ({
      x: dailySeries.length === 1 ? width / 2 : padX + i * stepX,
      y: height - padY - (d.downloadMb / maxVal) * (height - padY * 2),
    }));
    const ulPoints = dailySeries.map((d, i) => ({
      x: dailySeries.length === 1 ? width / 2 : padX + i * stepX,
      y: height - padY - (d.uploadMb / maxVal) * (height - padY * 2),
    }));

    const dlPath = buildSmoothPath(dlPoints);
    const ulPath = buildSmoothPath(ulPoints);
    const dlArea =
      dlPoints.length > 1
        ? `${dlPath} L ${dlPoints[dlPoints.length - 1].x.toFixed(1)} ${height} L ${dlPoints[0].x.toFixed(1)} ${height} Z`
        : '';

    return { width, height, dlPath, dlArea, ulPath, dlPoints, ulPoints };
  }, [dailySeries]);

  // Proporção Download/Total para o anel do card Consumo Total
  const downloadRatio = useMemo(() => {
    const dl = parseFormattedToMb(totals?.bytes_in_formatted);
    const ul = parseFormattedToMb(totals?.bytes_out_formatted);
    const total = dl + ul;
    if (total <= 0) return 0.72;
    return Math.min(0.95, Math.max(0.08, dl / total));
  }, [totals]);

  const activeSessionsCount = useMemo(
    () => sessions.filter((s) => s.is_active).length,
    [sessions],
  );

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const sortedSessions = useMemo(() => {
    const copy = [...sessions];
    const dir = sortDir === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      switch (sortKey) {
        case 'date':
          return (parseBrDate(a.date) - parseBrDate(b.date)) * dir;
        case 'connected':
          return a.connected_display.localeCompare(b.connected_display) * dir;
        case 'download':
          return (
            (parseFormattedToMb(a.bytes_in_formatted) -
              parseFormattedToMb(b.bytes_in_formatted)) *
            dir
          );
        case 'upload':
          return (
            (parseFormattedToMb(a.bytes_out_formatted) -
              parseFormattedToMb(b.bytes_out_formatted)) *
            dir
          );
        case 'total':
          return (
            (parseFormattedToMb(a.bytes_total_formatted) -
              parseFormattedToMb(b.bytes_total_formatted)) *
            dir
          );
        case 'status':
          return (Number(a.is_active) - Number(b.is_active)) * dir;
        default:
          return 0;
      }
    });
    return copy;
  }, [sessions, sortKey, sortDir]);

  const ringRadius = 15;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - downloadRatio);

  const inp =
    'w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-xs text-gray-900 outline-none transition-colors focus:border-black/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:border-white/25';

  return (
    <div className="space-y-4 print:space-y-3">
      {/* Ações no topo direito */}
      <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
        <button
          type="button"
          onClick={handlePrint}
          disabled={!sessions.length}
          className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-[#15171C] dark:text-white/85 dark:hover:bg-white/[0.08]"
        >
          <IoDocumentTextOutline size={14} />
          <span>PDF / Imprimir</span>
        </button>
        <button
          type="button"
          onClick={handleExcel}
          disabled={!sessions.length}
          className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-[#15171C] dark:text-white/85 dark:hover:bg-white/[0.08]"
        >
          <IoDownloadOutline size={14} />
          <span>Exportar Excel</span>
        </button>
      </div>

      {/* Bento KPI Strip + Gráfico de Consumo Diário */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-12">
        {/* Tempo Conectado */}
        <div className="rounded-[20px] border border-emerald-200/80 bg-emerald-50/70 p-4 dark:border-emerald-500/20 dark:bg-emerald-500/10 xl:col-span-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Tempo Conectado
            </span>
            <IoTimeOutline size={14} className="flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 truncate text-[17px] font-bold tracking-tight tabular-nums text-gray-900 dark:text-white">
            {totals?.connected_formatted || '—'}
          </div>
        </div>

        {/* Tempo Desconectado */}
        <div className="rounded-[20px] border border-amber-200/80 bg-amber-50/70 p-4 dark:border-amber-500/20 dark:bg-amber-500/10 xl:col-span-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Tempo Desconectado
            </span>
            <IoTimeOutline size={14} className="flex-shrink-0 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2 truncate text-[17px] font-bold tracking-tight tabular-nums text-gray-900 dark:text-white">
            {totals?.disconnected_formatted || '—'}
          </div>
        </div>

        {/* Download */}
        <div className="rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] xl:col-span-1.5 xl:col-span-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-white/45">
              Download
            </span>
            <IoArrowDownOutline size={14} className="flex-shrink-0 text-emerald-500" />
          </div>
          <div className="mt-2 truncate text-[17px] font-bold tracking-tight tabular-nums text-gray-900 dark:text-white">
            {totals?.bytes_in_formatted || '—'}
          </div>
        </div>

        {/* Upload */}
        <div className="rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] xl:col-span-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-white/45">
              Upload
            </span>
            <IoArrowUpOutline size={14} className="flex-shrink-0 text-blue-500" />
          </div>
          <div className="mt-2 truncate text-[17px] font-bold tracking-tight tabular-nums text-gray-900 dark:text-white">
            {totals?.bytes_out_formatted || '—'}
          </div>
        </div>

        {/* Consumo Total (Hero Dark) */}
        <div className="col-span-2 flex items-center justify-between gap-3 rounded-[20px] bg-[#111215] p-4 text-white shadow-sm sm:col-span-1 xl:col-span-2">
          <div className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-white/55">
              Consumo Total
            </span>
            <div className="mt-2 truncate text-[18px] font-bold tracking-tight tabular-nums text-white">
              {totals?.bytes_total_formatted || '—'}
            </div>
          </div>
          <svg
            width="38"
            height="38"
            viewBox="0 0 38 38"
            className="flex-shrink-0 -rotate-90"
            aria-hidden
          >
            <circle
              cx="19"
              cy="19"
              r={ringRadius}
              fill="none"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="3.5"
            />
            <circle
              cx="19"
              cy="19"
              r={ringRadius}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={ringCirc}
              strokeDashoffset={ringOffset}
            />
          </svg>
        </div>

        {/* Consumo Diário no Período */}
        <div className="relative col-span-2 rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] sm:col-span-3 xl:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-bold text-gray-900 dark:text-white">
              Consumo Diário
            </span>
            <span className="flex-shrink-0 text-[10px] text-gray-400 dark:text-white/45">
              MB/GB
            </span>
          </div>

          {dailySeries.length === 0 ? (
            <div className="mt-3 flex h-[44px] items-center justify-center text-[11px] text-gray-400">
              Sem dados no período
            </div>
          ) : (
            <div
              className="relative mt-2"
              onMouseLeave={() => setHoveredDayIdx(null)}
            >
              <svg
                viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                className="h-[44px] w-full overflow-visible"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="trafficDlFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {chartGeometry.dlArea && (
                  <path d={chartGeometry.dlArea} fill="url(#trafficDlFill)" />
                )}
                {chartGeometry.dlPath && (
                  <path
                    d={chartGeometry.dlPath}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                )}
                {chartGeometry.ulPath && (
                  <path
                    d={chartGeometry.ulPath}
                    fill="none"
                    stroke="#3B82F6"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                )}
                {chartGeometry.dlPoints.map((pt, idx) => (
                  <rect
                    key={dailySeries[idx].date}
                    x={pt.x - chartGeometry.width / Math.max(dailySeries.length * 2, 2)}
                    y={0}
                    width={chartGeometry.width / Math.max(dailySeries.length, 1)}
                    height={chartGeometry.height}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredDayIdx(idx)}
                  />
                ))}
                {hoveredDayIdx !== null && chartGeometry.dlPoints[hoveredDayIdx] && (
                  <circle
                    cx={chartGeometry.dlPoints[hoveredDayIdx].x}
                    cy={chartGeometry.dlPoints[hoveredDayIdx].y}
                    r="3.2"
                    fill="#10B981"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                )}
              </svg>

              {hoveredDayIdx !== null && dailySeries[hoveredDayIdx] && (
                <div className="pointer-events-none absolute -top-12 right-0 z-20 whitespace-nowrap rounded-xl bg-[#111215] px-2.5 py-1.5 text-[10px] text-white shadow-lg dark:bg-white dark:text-[#111215]">
                  <div className="font-bold">{dailySeries[hoveredDayIdx].date}</div>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="text-emerald-400 dark:text-emerald-600">
                      ↓ {formatMbHuman(dailySeries[hoveredDayIdx].downloadMb)}
                    </span>
                    <span className="text-blue-400 dark:text-blue-600">
                      ↑ {formatMbHuman(dailySeries[hoveredDayIdx].uploadMb)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Card: Filtros de Consulta */}
      <div className="rounded-[20px] border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] print:border-0 print:p-0">
        <div className="mb-3.5 text-[13px] font-bold text-gray-900 dark:text-white print:hidden">
          Filtros de Consulta
        </div>

        <div className="grid grid-cols-1 items-end gap-3 lg:grid-cols-12 print:hidden">
          <label className="space-y-1.5 lg:col-span-4">
            <span className="block text-[11px] font-semibold text-gray-500 dark:text-white/55">
              Serviço / Contrato
            </span>
            <select
              value={contractId}
              onChange={(e) => setContractId(e.target.value)}
              className={inp}
            >
              {selectOptions.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 lg:col-span-2">
            <span className="block text-[11px] font-semibold text-gray-500 dark:text-white/55">
              Data Inicial
            </span>
            <input
              type="datetime-local"
              step={1}
              value={dateFrom.slice(0, 19)}
              onChange={(e) =>
                setDateFrom(e.target.value.length === 16 ? `${e.target.value}:00` : e.target.value)
              }
              className={inp}
            />
          </label>

          <label className="space-y-1.5 lg:col-span-2">
            <span className="block text-[11px] font-semibold text-gray-500 dark:text-white/55">
              Data Final
            </span>
            <input
              type="datetime-local"
              step={1}
              value={dateTo.slice(0, 19)}
              onChange={(e) =>
                setDateTo(e.target.value.length === 16 ? `${e.target.value}:00` : e.target.value)
              }
              className={inp}
            />
          </label>

          <div className="space-y-1.5 lg:col-span-3">
            <span className="block text-[11px] font-semibold text-gray-500 dark:text-white/55">
              Opções
            </span>
            <div className="flex flex-wrap items-center gap-3 py-1">
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={starttimeOnly}
                  onChange={(e) => setStarttimeOnly(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-gray-300 accent-[#111215]"
                />
                <span className="leading-tight">
                  <span className="block text-[11px] font-semibold text-gray-800 dark:text-white/90">
                    Início da Sessão
                  </span>
                  <span className="block text-[10px] text-gray-400">Filtrar por início</span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={showOffline}
                  onChange={(e) => setShowOffline(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-gray-300 accent-[#111215]"
                />
                <span className="leading-tight">
                  <span className="block text-[11px] font-semibold text-gray-800 dark:text-white/90">
                    Exibir desconexões
                  </span>
                  <span className="block text-[10px] text-gray-400">Incluir encerradas</span>
                </span>
              </label>
            </div>
          </div>

          <div className="flex justify-end lg:col-span-1">
            <button
              type="button"
              onClick={load}
              disabled={loading || !contractId}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#111215] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215] dark:hover:bg-gray-200"
            >
              {loading ? (
                <IoSyncOutline size={14} className="animate-spin" />
              ) : (
                <IoSearchOutline size={14} />
              )}
              <span>Consultar</span>
            </button>
          </div>
        </div>

        <div className="mt-4 hidden text-sm print:block">
          <p className="font-semibold">{clientName}</p>
          <p>
            Período: {toApiDate(dateFrom)} até {toApiDate(dateTo)}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Seção: Histórico de Sessões e Consumo */}
      <div className="space-y-2.5">
        <h3 className="text-[14px] font-bold tracking-tight text-gray-900 dark:text-white">
          Histórico de Sessões e Consumo
        </h3>

        <div className="overflow-hidden rounded-[20px] border border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
          {/* Header interno da tabela */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-5 py-3.5 dark:border-white/[0.08]">
            <span className="text-xs font-bold text-gray-900 dark:text-white">
              Sessões Registradas no Período
            </span>
            <span className="text-[11px] font-medium text-gray-400 dark:text-white/45">
              {activeSessionsCount} {activeSessionsCount === 1 ? 'sessão ativa' : 'sessões ativas'}{' '}
              • {sessions.length} {sessions.length === 1 ? 'sessão no período' : 'sessões no período'}
            </span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-gray-400">
              <IoSyncOutline className="animate-spin" size={18} />
              <span>Consultando sessões...</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:border-white/[0.08] dark:text-white/45">
                    <th className="py-3 pl-5 pr-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('date')}
                        className="inline-flex items-center gap-1 hover:text-gray-700 dark:hover:text-white"
                      >
                        <span>Data</span>
                        <IoSwapVerticalOutline size={11} />
                      </button>
                    </th>
                    <th className="px-3 py-3">IP / Prefixo IPv6</th>
                    <th className="px-3 py-3">MAC Address</th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('connected')}
                        className="inline-flex items-center gap-1 hover:text-gray-700 dark:hover:text-white"
                      >
                        <span>Conectou</span>
                        <IoSwapVerticalOutline size={11} />
                      </button>
                    </th>
                    <th className="px-3 py-3">Desconectou</th>
                    <th className="px-3 py-3">Tempo</th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('download')}
                        className="inline-flex items-center gap-1 hover:text-gray-700 dark:hover:text-white"
                      >
                        <span>Download</span>
                        <IoSwapVerticalOutline size={11} />
                      </button>
                    </th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('upload')}
                        className="inline-flex items-center gap-1 hover:text-gray-700 dark:hover:text-white"
                      >
                        <span>Upload</span>
                        <IoSwapVerticalOutline size={11} />
                      </button>
                    </th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('total')}
                        className="inline-flex items-center gap-1 hover:text-gray-700 dark:hover:text-white"
                      >
                        <span>Total</span>
                        <IoSwapVerticalOutline size={11} />
                      </button>
                    </th>
                    <th className="py-3 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('status')}
                        className="inline-flex items-center gap-1 hover:text-gray-700 dark:hover:text-white"
                      >
                        <span>Status</span>
                        <IoSwapVerticalOutline size={11} />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {sortedSessions.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-5 py-12 text-center text-xs text-gray-400">
                        Nenhuma sessão encontrada no período selecionado.
                      </td>
                    </tr>
                  ) : (
                    sortedSessions.map((row) => {
                      const ipv6Combined = [row.ipv6_prefix, row.ipv6_pd]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <tr
                          key={row.id}
                          className="transition-colors hover:bg-[#FAFBFD] dark:hover:bg-white/[0.02]"
                        >
                          <td className="whitespace-nowrap py-3.5 pl-5 pr-3 font-semibold tabular-nums text-gray-800 dark:text-white/90">
                            {row.date}
                          </td>
                          <td className="px-3 py-3.5 font-mono text-[11px] text-gray-800 dark:text-white/85">
                            <span>{row.ip_address || '—'}</span>
                            {ipv6Combined && (
                              <span className="ml-1.5 text-gray-400 dark:text-white/45">
                                • {ipv6Combined}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 font-mono text-[11px] text-gray-600 dark:text-white/65">
                            {row.mac_address || '—'}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 tabular-nums text-gray-700 dark:text-white/80">
                            {row.connected_display}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 tabular-nums text-gray-500 dark:text-white/55">
                            {row.is_active ? (
                              <span className="text-gray-400 dark:text-white/40">
                                — (Em andamento)
                              </span>
                            ) : (
                              row.disconnected_display || '—'
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 font-medium tabular-nums text-gray-800 dark:text-white/85">
                            {row.duration_formatted}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 font-medium tabular-nums text-gray-800 dark:text-white/85">
                            {row.bytes_in_formatted}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 font-medium tabular-nums text-gray-800 dark:text-white/85">
                            {row.bytes_out_formatted}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 font-bold tabular-nums text-gray-900 dark:text-white">
                            {row.bytes_total_formatted}
                          </td>
                          <td className="whitespace-nowrap py-3.5 pl-3 pr-5 text-right">
                            {row.is_active ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                Conectado
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-white/[0.08] dark:text-white/65">
                                <span className="h-1.5 w-1.5 rounded-full bg-gray-400" />
                                Encerrado
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
