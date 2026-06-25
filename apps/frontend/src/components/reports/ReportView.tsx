'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useReactToPrint } from 'react-to-print';
import { Loader2, FileSpreadsheet, Printer } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getCompanySettings } from '@/lib/api';
import { getNasList } from '@/lib/network-api';
import { getOlts } from '@/lib/olt-api';
import { fetchReport } from '@/lib/reports-api';
import { exportToExcel } from '@/lib/report-export';
import type { ReportDef } from '@/lib/report-config';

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
  const printRef = useRef<HTMLDivElement>(null);
  const dates = defaultDates();
  const [startDate, setStartDate] = useState(dates.start);
  const [endDate, setEndDate] = useState(dates.end);
  const [status, setStatus] = useState(def.defaultStatus ?? '');
  const [nasId, setNasId] = useState('');
  const [oltId, setOltId] = useState('');
  const [nasList, setNasList] = useState<any[]>([]);
  const [oltList, setOltList] = useState<any[]>([]);
  const [company, setCompany] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (def.nasFilter) getNasList().then((r) => setNasList(r.data || [])).catch(() => {});
    if (def.oltFilter) getOlts().then((r) => setOltList(r.data || [])).catch(() => {});
    if (def.formalHeader) getCompanySettings().then((r) => setCompany(r.data)).catch(() => {});
  }, [def.nasFilter, def.oltFilter, def.formalHeader]);

  const handlePrint = useReactToPrint({ contentRef: printRef });

  const generate = async () => {
    setLoading(true);
    setError('');
    try {
      const params: Record<string, string> = {};
      if (def.dateRange) {
        if (!startDate || !endDate) {
          setError('Informe data inicio e fim');
          setLoading(false);
          return;
        }
        const startKey = def.dateParams?.start ?? 'start';
        const endKey = def.dateParams?.end ?? 'end';
        params[startKey] = startDate;
        params[endKey] = endDate;
      }
      if (def.statusOptions) params.status = status || def.defaultStatus || 'online';
      if (def.nasFilter && nasId) params.nas_id = nasId;
      if (def.oltFilter && oltId) params.olt_id = oltId;

      const { data } = await fetchReport(def.endpoint, params);
      setResult(data);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao gerar relatorio');
      setResult(null);
    }
    setLoading(false);
  };

  const exportExcel = useCallback(() => {
    if (!result?.rows?.length) return;
    try {
      const flat = result.rows.map((row: Record<string, unknown>) => {
        const out: Record<string, string> = {};
        def.columns.forEach((col) => {
          if (col.showWhenStatus && col.showWhenStatus !== status) return;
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
  const visibleColumns = def.columns.filter(
    (col) => !col.showWhenStatus || col.showWhenStatus === status,
  );
  const providerName = user?.provider?.name || company?.trade_name || company?.company_name || 'Provedor';

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">{def.title}</h1>

      <div className="provix-card mb-6 space-y-4">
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
              <label className="provix-label mb-1 block">Status</label>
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

        <button
          type="button"
          onClick={generate}
          disabled={loading}
          className="btn-primary disabled:opacity-50"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : 'Gerar Relatorio'}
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
              {result.total_value != null && (
                <p className="text-sm provix-label">
                  Valor total:{' '}
                  {Number(result.total_value).toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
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
                      Periodo: {new Date(startDate).toLocaleDateString('pt-BR')} a{' '}
                      {new Date(endDate).toLocaleDateString('pt-BR')}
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
              <p className="py-6 text-center text-sm provix-label">Nenhum registro no periodo</p>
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
