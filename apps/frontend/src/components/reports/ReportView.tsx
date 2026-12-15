'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useReactToPrint } from 'react-to-print';
import { Loader2, FileSpreadsheet, Printer } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getCompanySettings } from '@/lib/api';
import { getNasList, getPops } from '@/lib/network-api';
import { getOlts } from '@/lib/olt-api';
import { fetchReport } from '@/lib/reports-api';
import { exportToExcel } from '@/lib/report-export';
import type { ReportDef } from '@/lib/report-config';
import { formatDateBr } from '@/lib/format-date';

type Props = {
  def: ReportDef;
};

function defaultDates() {
  const end = new Date();
  const start = new Date();
  start.setDate(1);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

function toDateTimeLocal(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultDateTimes() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 7);
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 0, 0);
  return {
    start: toDateTimeLocal(start),
    end: toDateTimeLocal(end),
  };
}

function formatCell(value: unknown, format?: string) {
  if (value == null || value === '') return '—';
  if (format === 'money') {
    return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  if (format === 'date') {
    return new Date(String(value)).toLocaleDateString('pt-BR');
  }
  if (format === 'datetime') {
    return new Date(String(value)).toLocaleString('pt-BR');
  }
  if (format === 'signal') {
    return `${value} dBm`;
  }
  return String(value);
}

function clientFichaHref(row: Record<string, unknown>): string | null {
  const id = Number(row.client_id);
  return id > 0 ? `/clientes/${id}` : null;
}

function signalBadge(quality?: string) {
  if (!quality) return null;
  const map: Record<string, string> = {
    Otimo: 'bg-green-100 text-green-700 border-green-300',
    Bom: 'bg-yellow-100 text-yellow-700 border-yellow-300',
    Regular: 'bg-orange-100 text-orange-700 border-orange-300',
    Ruim: 'bg-red-100 text-red-700 border-red-300',
  };
  const cls = map[quality] || 'bg-gray-100 text-gray-600';
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${cls}`}>
      {quality}
    </span>
  );
}

export default function ReportView({ def }: Props) {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const printRef = useRef<HTMLDivElement>(null);
  const dates = defaultDates();
  const dateTimes = defaultDateTimes();
  const [startDate, setStartDate] = useState(def.authSearchForm ? dateTimes.start : dates.start);
  const [endDate, setEndDate] = useState(def.authSearchForm ? dateTimes.end : dates.end);
  const [status, setStatus] = useState(def.defaultStatus ?? '');
  const [nasId, setNasId] = useState('');
  const [popId, setPopId] = useState(searchParams.get('pop_id') || '');
  const [oltId, setOltId] = useState('');
  const [authOnline, setAuthOnline] = useState(false);
  const [authIp, setAuthIp] = useState('');
  const [authIpv6Pd, setAuthIpv6Pd] = useState('');
  const [authIpv6Prefix, setAuthIpv6Prefix] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authUserDetail, setAuthUserDetail] = useState(false);
  const [nasList, setNasList] = useState<any[]>([]);
  const [popList, setPopList] = useState<any[]>([]);
  const [oltList, setOltList] = useState<any[]>([]);
  const [company, setCompany] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (def.nasFilter) getNasList().then((r) => setNasList(r.data || [])).catch(() => {});
    if (def.popFilter) getPops().then((r) => setPopList(r.data || [])).catch(() => {});
    if (def.oltFilter) getOlts().then((r) => setOltList(r.data || [])).catch(() => {});
    if (def.formalHeader) getCompanySettings().then((r) => setCompany(r.data)).catch(() => {});
  }, [def.nasFilter, def.popFilter, def.oltFilter, def.formalHeader]);

  const handlePrint = useReactToPrint({ contentRef: printRef });

  const generate = async (silent?: boolean) => {
    const quiet = silent === true;
    if (!quiet) {
      setLoading(true);
      setError('');
    }
    try {
      const params: Record<string, string> = {};
      if (def.dateRange) {
        if (!startDate || !endDate) {
          if (!quiet) {
            setError('Informe data inicio e fim');
            setLoading(false);
          }
          return;
        }
        const startKey = def.dateParams?.start ?? 'start';
        const endKey = def.dateParams?.end ?? 'end';
        params[startKey] = startDate;
        params[endKey] = endDate;
      }
      if (def.authSearchForm) {
        if (!authIp.trim() && !authIpv6Pd.trim() && !authIpv6Prefix.trim() && !authUsername.trim()) {
          if (!quiet) {
            setError('Informe ao menos um criterio: Endereco IP, IPv6 PD, IPv6 Prefix ou Login PPPoE');
            setLoading(false);
          }
          return;
        }
        if (authIp.trim()) params.ip = authIp.trim();
        if (authIpv6Pd.trim()) params.ipv6_pd = authIpv6Pd.trim();
        if (authIpv6Prefix.trim()) params.ipv6_prefix = authIpv6Prefix.trim();
        if (authUsername.trim()) params.username = authUsername.trim();
        if (authOnline) params.online = '1';
        if (authUserDetail) params.user_detail = '1';
      }
      if (def.statusOptions) {
        const key = def.statusParam ?? 'status';
        if (def.statusParam) {
          if (status) params[key] = status;
        } else {
          params.status = status || def.defaultStatus || 'online';
        }
      }
      if (def.nasFilter && nasId) params.nas_id = nasId;
      if (def.popFilter && popId) params.pop_id = popId;
      if (def.oltFilter && oltId) params.olt_id = oltId;

      const { data } = await fetchReport(def.endpoint, params);
      setResult(data);
      if (quiet) setError('');
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao gerar relatorio');
      if (!quiet) setResult(null);
    }
    if (!quiet) setLoading(false);
  };

  const generateRef = useRef(generate);
  generateRef.current = generate;

  useEffect(() => {
    if (!def.autoLoad) return;
    void generateRef.current(false);
  }, [def.autoLoad]);

  useEffect(() => {
    if (!def.refreshIntervalMs) return;
    const timer = window.setInterval(() => {
      void generateRef.current(true);
    }, def.refreshIntervalMs);
    return () => window.clearInterval(timer);
  }, [def.refreshIntervalMs]);

  const exportExcel = useCallback(() => {
    if (!result?.rows?.length) return;
    try {
      const flat = result.rows.map((row: Record<string, unknown>) => {
        const out: Record<string, string> = {};
        def.columns.forEach((col) => {
          if (col.showWhenStatus) {
            const allowed = col.showWhenStatus.split(',').map((s) => s.trim());
            if (!allowed.includes(status)) return;
          }
          out[col.label] = formatCell(row[col.key], col.format);
        });
        return out;
      });
      const slug = def.type.replace(/_/g, '-');
      exportToExcel(flat, `relatorio-${slug}-${startDate}-${endDate}`);
    } catch {
      setError('Erro ao exportar Excel');
    }
  }, [result, def, startDate, endDate, status]);

  const rows = result?.rows || [];
  const visibleColumns = def.columns.filter((col) => {
    if (def.authSearchForm && col.key === 'client_name' && !authUserDetail && !result?.user_detail) {
      return false;
    }
    if (!col.showWhenStatus) return true;
    const allowed = col.showWhenStatus.split(',').map((s) => s.trim());
    return allowed.includes(status);
  });
  const providerName = user?.provider?.name || company?.trade_name || company?.company_name || 'Provedor';

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">{def.title}</h1>

      <div className="provix-card mb-6 space-y-4">
        {def.authSearchForm ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex items-center gap-2 md:col-span-2">
              <input
                id="auth-online"
                type="checkbox"
                checked={authOnline}
                onChange={(e) => setAuthOnline(e.target.checked)}
                className="rounded border-gray-300"
              />
              <label htmlFor="auth-online" className="text-sm">
                Online
              </label>
            </div>

            <div>
              <label className="provix-label mb-1 block">
                Data Inicial <span className="text-red-500">*</span>
              </label>
              <input
                type="datetime-local"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
              />
              <span className="mt-1 block text-xs text-gray-500">DD/MM/AAAA HH:mm</span>
            </div>

            <div>
              <label className="provix-label mb-1 block">
                Data Final <span className="text-red-500">*</span>
              </label>
              <input
                type="datetime-local"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
              />
              <span className="mt-1 block text-xs text-gray-500">DD/MM/AAAA HH:mm</span>
            </div>

            <div className="md:col-span-2">
              <label className="provix-label mb-1 block">Endereco IP</label>
              <textarea
                value={authIp}
                onChange={(e) => setAuthIp(e.target.value)}
                rows={4}
                placeholder={"Um IP por linha, ex:\n100.65.11.48\n100.66.0.142"}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-sm dark:border-gray-700 dark:bg-gray-900"
              />
            </div>

            {def.nasFilter && (
              <div>
                <label className="provix-label mb-1 block">NAS</label>
                <select
                  value={nasId}
                  onChange={(e) => setNasId(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                >
                  <option value="">Todos</option>
                  {nasList.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="provix-label mb-1 block">IPv6 Delegated (PD)</label>
              <input
                type="text"
                value={authIpv6Pd}
                onChange={(e) => setAuthIpv6Pd(e.target.value)}
                placeholder="2804:3278:148:a300::/58"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-sm dark:border-gray-700 dark:bg-gray-900"
              />
            </div>

            <div>
              <label className="provix-label mb-1 block">IPv6 Prefix</label>
              <input
                type="text"
                value={authIpv6Prefix}
                onChange={(e) => setAuthIpv6Prefix(e.target.value)}
                placeholder="2804:3278:148:633::/64"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-sm dark:border-gray-700 dark:bg-gray-900"
              />
            </div>

            <div>
              <label className="provix-label mb-1 block">Login PPPoE</label>
              <input
                type="text"
                value={authUsername}
                onChange={(e) => setAuthUsername(e.target.value)}
                placeholder="usuario@provedor ou CPF"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-sm dark:border-gray-700 dark:bg-gray-900"
              />
            </div>

            <div className="flex items-center gap-2 md:col-span-2">
              <input
                id="auth-user-detail"
                type="checkbox"
                checked={authUserDetail}
                onChange={(e) => setAuthUserDetail(e.target.checked)}
                className="rounded border-gray-300"
              />
              <label htmlFor="auth-user-detail" className="text-sm">
                Detalhar Login (exibe nome do cliente)
              </label>
            </div>

            <p className="text-xs text-gray-500 md:col-span-2">
              Obrigatorios: periodo + ao menos um criterio (IP, IPv6 ou Login). Nao lista todos os clientes.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-4">
            {def.dateRange && (
              <>
                <div>
                  <label className="provix-label mb-1 block">Data inicio</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                  />
                </div>
                <div>
                  <label className="provix-label mb-1 block">Data fim</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                  />
                </div>
              </>
            )}
            {def.statusOptions && (
              <div>
                <label className="provix-label mb-1 block">{def.statusLabel || 'Status'}</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                >
                  {def.statusOptions.map((opt) => (
                    <option key={opt.value || 'all'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {def.nasFilter && (
              <div>
                <label className="provix-label mb-1 block">NAS</label>
                <select
                  value={nasId}
                  onChange={(e) => setNasId(e.target.value)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                >
                  <option value="">Todos</option>
                  {nasList.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {def.popFilter && (
              <div>
                <label className="provix-label mb-1 block">POP</label>
                <select
                  value={popId}
                  onChange={(e) => setPopId(e.target.value)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                >
                  <option value="">Todos</option>
                  {popList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {def.oltFilter && (
              <div>
                <label className="provix-label mb-1 block">OLT</label>
                <select
                  value={oltId}
                  onChange={(e) => setOltId(e.target.value)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                >
                  <option value="">Todas</option>
                  {oltList.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => { void generate(); }}
          disabled={loading}
          className="btn-primary disabled:opacity-50"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : def.authSearchForm ? 'Pesquisar' : 'Gerar Relatorio'}
        </button>

        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      {result && (
        <div className="provix-card">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">
                Total: {result.total ?? rows.length} registro(s)
              </p>
              {result.total_clients != null && (
                <p className="text-sm provix-label">
                  Clientes: {Number(result.total_clients).toLocaleString('pt-BR')}
                </p>
              )}
              {result.total_invoices != null && (
                <p className="text-sm provix-label">
                  Faturas geradas: {Number(result.total_invoices).toLocaleString('pt-BR')}
                </p>
              )}
              {result.total_value != null && (
                <p className="text-sm provix-label">
                  Valor total:{' '}
                  {Number(result.total_value).toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
                </p>
              )}
              {Array.isArray(result.totals_by_method) && result.totals_by_method.length > 0 && (
                <p className="mt-1 text-xs text-gray-500">
                  Por forma:{' '}
                  {result.totals_by_method
                    .map(
                      (t: { label: string; count: number; total: number }) =>
                        `${t.label} (${t.count} — ${Number(t.total).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })})`,
                    )
                    .join(' | ')}
                </p>
              )}
              {Array.isArray(result.totals_by_pop) && result.totals_by_pop.length > 0 && (
                <p className="mt-1 text-xs text-gray-500">
                  Por POP:{' '}
                  {result.totals_by_pop
                    .map(
                      (t: { pop_name: string; count: number }) =>
                        `${t.pop_name} (${t.count})`,
                    )
                    .join(' | ')}
                </p>
              )}
              {Array.isArray(result.totals_by_nas) && result.totals_by_nas.length > 0 && (
                <p className="mt-1 text-xs text-gray-500">
                  Por NAS:{' '}
                  {result.totals_by_nas
                    .map(
                      (t: { nas_name: string; count: number; total: number }) =>
                        `${t.nas_name} (${t.count} — ${Number(t.total).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })})`,
                    )
                    .join(' | ')}
                </p>
              )}
              {result.source === 'pppoe_sessions' && (
                <p className="text-xs text-amber-600">
                  Dados de sessoes PPPoE sincronizados com o Mikrotik a cada 5 minutos
                </p>
              )}
            </div>
            {rows.length > 0 && (
              <div className="flex gap-2">
                <button type="button" onClick={() => handlePrint()} className="btn-neutral text-sm">
                  <Printer size={14} />
                  Exportar PDF
                </button>
                <button type="button" onClick={exportExcel} className="btn-neutral text-sm">
                  <FileSpreadsheet size={14} />
                  Exportar Excel
                </button>
              </div>
            )}
          </div>

          <div ref={printRef} className="overflow-x-auto">
            {def.formalHeader && (
              <div className="mb-6 border-b border-gray-200 pb-4 print:border-0">
                <div className="text-center">
                  <div className="text-lg font-bold">{providerName}</div>
                  {company?.cnpj && <div className="text-sm">CNPJ: {company.cnpj}</div>}
                  {company?.address && <div className="text-sm">{company.address}</div>}
                  <div className="mt-4 text-base font-semibold">
                    RELATORIO DE LOGS DE AUTENTICACAO PPPoE
                  </div>
                  {def.dateRange && (
                    <div className="text-sm">
                      Periodo: {formatDateBr(startDate)} a{' '}
                      {formatDateBr(endDate)}
                    </div>
                  )}
                  <div className="text-sm">
                    Gerado em: {new Date().toLocaleString('pt-BR')}
                  </div>
                </div>
                <hr className="my-4" />
              </div>
            )}

            {rows.length === 0 ? (
              <p className="py-6 text-center text-sm provix-label">
                {def.dateRange ? 'Nenhum registro no periodo' : 'Nenhum registro encontrado'}
              </p>
            ) : (
              <table className="provix-table w-full min-w-[640px] text-sm">
                <thead>
                  <tr>
                    {visibleColumns.map((col) => (
                      <th key={col.key} className="text-left">
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row: Record<string, unknown>, idx: number) => (
                    <tr key={idx}>
                      {visibleColumns.map((col) => (
                        <td key={col.key}>
                          {col.key === 'signal_quality'
                            ? signalBadge(String(row[col.key] || ''))
                            : col.key === 'client_name' && clientFichaHref(row)
                              ? (
                                <Link
                                  href={clientFichaHref(row) as string}
                                  className="hover:underline"
                                  style={{ color: 'var(--foreground)' }}
                                >
                                  {formatCell(row[col.key], col.format)}
                                </Link>
                              )
                            : col.key === 'connection_status'
                              ? (
                                <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                  row[col.key] === 'Online'
                                    ? 'border-green-300 bg-green-100 text-green-700'
                                    : 'border-red-300 bg-red-100 text-red-700'
                                }`}>
                                  {String(row[col.key] || '—')}
                                </span>
                              )
                              : formatCell(row[col.key], col.format)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {def.formalHeader && rows.length > 0 && (
              <p className="mt-6 hidden text-center text-xs text-gray-500 print:block">
                Este documento foi gerado automaticamente pelo sistema Provix.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
