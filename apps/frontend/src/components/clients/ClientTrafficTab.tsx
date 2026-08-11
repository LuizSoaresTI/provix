'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, FileDown, Loader2, Printer } from 'lucide-react';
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

export default function ClientTrafficTab({ clientId, clientName, contracts }: Props) {
  const bounds = useMemo(() => monthBounds(), []);
  const [contractId, setContractId] = useState(
    contracts[0] ? String(contracts[0].id) : '',
  );
  const [dateFrom, setDateFrom] = useState(bounds.from);
  const [dateTo, setDateTo] = useState(bounds.to);
  const [starttimeOnly, setStarttimeOnly] = useState(true);
  const [showOffline, setShowOffline] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [contractOptions, setContractOptions] = useState<ContractOpt[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);

  useEffect(() => {
    if (!contractId && contracts[0]) setContractId(String(contracts[0].id));
  }, [contracts, contractId]);

  const load = useCallback(async () => {
    if (!contractId) {
      setError('Selecione um contrato/servico');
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
      setError(e.response?.data?.message || 'Erro ao consultar extrato de trafego');
      setSessions([]);
      setTotals(null);
    } finally {
      setLoading(false);
    }
  }, [clientId, contractId, dateFrom, dateTo, starttimeOnly, showOffline]);

  useEffect(() => {
    if (contractId) load();
    // carga inicial do mes corrente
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
    ];
    const lines = sessions.map((r) =>
      [
        r.date,
        r.ip_address || '',
        r.ipv6_prefix || '',
        r.ipv6_pd || '',
        r.mac_address || '',
        r.connected_display,
        r.disconnected_display,
        r.duration_formatted,
        r.bytes_in_formatted,
        r.bytes_out_formatted,
        r.bytes_total_formatted,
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
          label: `Contrato: ${c.id}, Login: ${c.pppoe_username || '—'}, MAC: ${c.mac_address || ''}, IP: ${c.ip_address || ''}`,
        }));

  return (
    <div className="space-y-4 print:space-y-3">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <div>
          <h3 className="font-semibold flex items-center gap-2">
            <Activity size={16} className="text-[#DC2626]" />
            Extrato de Trafego
          </h3>
          <p className="text-sm text-gray-500">
            Consumo e sessoes PPPoE do cliente no periodo
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handlePrint}
            disabled={!sessions.length}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 disabled:opacity-50 inline-flex items-center gap-1"
          >
            <Printer size={14} />
            PDF / Imprimir
          </button>
          <button
            type="button"
            onClick={handleExcel}
            disabled={!sessions.length}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 disabled:opacity-50 inline-flex items-center gap-1"
          >
            <FileDown size={14} />
            Excel
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111] print:border-0 print:p-0">
        <h4 className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-200 print:hidden">
          Consulta
        </h4>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 print:hidden">
          <label className="text-sm space-y-1">
            <span className="font-medium text-gray-600 dark:text-gray-300">Servico</span>
            <select
              value={contractId}
              onChange={(e) => setContractId(e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-[#1a1a1a] dark:text-gray-100"
            >
              {selectOptions.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <div className="hidden md:block" />
          <label className="text-sm space-y-1">
            <span className="font-medium text-gray-600 dark:text-gray-300">Data Inicial</span>
            <input
              type="datetime-local"
              step={1}
              value={dateFrom.slice(0, 19)}
              onChange={(e) => setDateFrom(e.target.value.length === 16 ? `${e.target.value}:00` : e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-[#1a1a1a] dark:text-gray-100"
            />
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium text-gray-600 dark:text-gray-300">Data Final</span>
            <input
              type="datetime-local"
              step={1}
              value={dateTo.slice(0, 19)}
              onChange={(e) => setDateTo(e.target.value.length === 16 ? `${e.target.value}:00` : e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-[#1a1a1a] dark:text-gray-100"
            />
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-300">
            <input
              type="checkbox"
              checked={starttimeOnly}
              onChange={(e) => setStarttimeOnly(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-gray-300 text-[#DC2626] focus:ring-[#DC2626]"
            />
            <span>
              <span className="font-medium">Inicio da Sessao</span>
              <span className="block text-xs text-gray-400">
                Se marcado, a busca usa apenas a data de inicio das sessoes. Desmarque para buscar tambem pelo encerramento.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-300">
            <input
              type="checkbox"
              checked={showOffline}
              onChange={(e) => setShowOffline(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-gray-300 text-[#DC2626] focus:ring-[#DC2626]"
            />
            <span>
              <span className="font-medium">Exibir desconexoes</span>
              <span className="block text-xs text-gray-400">
                Inclui sessoes ja encerradas no periodo. Desmarcado: apenas sessoes ainda ativas.
              </span>
            </span>
          </label>
        </div>
        <div className="mt-4 print:hidden">
          <button
            type="button"
            onClick={load}
            disabled={loading || !contractId}
            className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {loading ? 'Consultando...' : 'Consultar'}
          </button>
        </div>

        <div className="mt-4 hidden print:block text-sm">
          <p className="font-semibold">{clientName}</p>
          <p>
            Periodo: {toApiDate(dateFrom)} ate {toApiDate(dateTo)}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-gray-400" size={24} />
        </div>
      ) : (
        <>
          {totals && (
            <div className="space-y-1 text-right text-sm">
              <div>
                Total Tempo Desconectado:{' '}
                <span className="text-lg font-bold text-[#c660ad]">{totals.disconnected_formatted}</span>
              </div>
              <div>
                Total Tempo Conectado:{' '}
                <span className="text-lg font-bold text-[#c660ad]">{totals.connected_formatted}</span>
              </div>
              <div>
                Total Download:{' '}
                <span className="text-lg font-bold text-[#596EA5]">{totals.bytes_in_formatted}</span>
              </div>
              <div>
                Total Upload:{' '}
                <span className="text-lg font-bold text-[#ec6a1c]">{totals.bytes_out_formatted}</span>
              </div>
              <div>
                Total:{' '}
                <span className="text-lg font-bold text-[#596EA5]">{totals.bytes_total_formatted}</span>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
            <table className="w-full min-w-[1000px] text-center text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800">
                  <th className="p-2 font-medium text-gray-500">Data</th>
                  <th className="p-2 font-medium text-gray-500">IP</th>
                  <th className="p-2 font-medium text-gray-500">IPv6 Prefix</th>
                  <th className="p-2 font-medium text-gray-500">IPv6 PD</th>
                  <th className="p-2 font-medium text-gray-500">MAC</th>
                  <th className="p-2 font-medium text-gray-500">Conectou</th>
                  <th className="p-2 font-medium text-gray-500">Desconectou</th>
                  <th className="p-2 font-medium text-gray-500">Tempo</th>
                  <th className="p-2 font-medium text-gray-500">Download</th>
                  <th className="p-2 font-medium text-gray-500">Upload</th>
                  <th className="p-2 font-medium text-gray-500">Total</th>
                </tr>
              </thead>
              <tbody>
                {sessions.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-8 text-gray-500">
                      Nenhuma sessao encontrada no periodo.
                    </td>
                  </tr>
                ) : (
                  sessions.map((row) => (
                    <tr key={row.id} className="border-b border-gray-100 dark:border-gray-800">
                      <td className="p-2 text-[#c660ad]">{row.date}</td>
                      <td className="p-2 font-mono">{row.ip_address || ''}</td>
                      <td className="p-2 font-mono text-[10px]">{row.ipv6_prefix || ''}</td>
                      <td className="p-2 font-mono text-[10px]">{row.ipv6_pd || ''}</td>
                      <td className="p-2 font-mono">{row.mac_address || ''}</td>
                      <td className="p-2">{row.connected_display}</td>
                      <td className="p-2">{row.disconnected_display}</td>
                      <td className="p-2">{row.duration_formatted}</td>
                      <td className="p-2 text-[#596EA5]">{row.bytes_in_formatted}</td>
                      <td className="p-2 text-[#ec6a1c]">{row.bytes_out_formatted}</td>
                      <td className="p-2 font-semibold text-[#18749E]">{row.bytes_total_formatted}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
