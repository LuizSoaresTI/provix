'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { getOpenInvoicesDetailByNas } from '@/lib/api';
import { getNasList } from '@/lib/network-api';
import { fmtBRL, fmtDate } from '@/lib/company-finance-utils';
import {
  btnPrimary,
  FieldLabel,
  inputClass,
  selectClass,
} from '@/components/company-finance/CompanyFinanceUi';
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge';

type NasOption = { id: number; name: string };

type InvoiceRow = {
  client_name: string;
  invoice_id?: number;
  id?: number;
  reference_month: string;
  total?: number;
  amount?: number;
  due_date: string;
  status: string;
};

type NasGroup = {
  nas_id: number | null;
  nas_name: string;
  total_open: number;
  total_overdue: number;
  invoices: InvoiceRow[];
};

export default function FaturasPorNasReportPage() {
  const [nasList, setNasList] = useState<NasOption[]>([]);
  const [groups, setGroups] = useState<NasGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [nasId, setNasId] = useState('');
  const [status, setStatus] = useState('');
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');

  useEffect(() => {
    getNasList()
      .then((r) => setNasList(r.data || []))
      .catch(() => setNasList([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = {};
      if (nasId) params.nas_id = +nasId;
      if (status) params.status = status;
      if (dueFrom) params.due_date_from = dueFrom;
      if (dueTo) params.due_date_to = dueTo;
      const { data } = await getOpenInvoicesDetailByNas(params);
      setGroups(Array.isArray(data) ? data : []);
    } catch {
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, [nasId, status, dueFrom, dueTo]);

  useEffect(() => {
    load();
  }, [load]);

  const invoiceId = (row: InvoiceRow) => row.invoice_id ?? row.id ?? '-';
  const invoiceTotal = (row: InvoiceRow) => row.total ?? row.amount ?? 0;

  return (
    <div>
      <Link href="/relatorios" className="mb-4 inline-block text-sm text-[#DC2626] underline">
        Voltar aos relatorios
      </Link>

      <h1 className="text-2xl font-bold">Faturas em Aberto por NAS</h1>
      <p className="mb-6 text-sm text-gray-500">Relatorio de inadimplencia por equipamento de rede</p>

      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
        <div className="min-w-[160px]">
          <FieldLabel>NAS</FieldLabel>
          <select value={nasId} onChange={(e) => setNasId(e.target.value)} className={selectClass}>
            <option value="">Todos</option>
            {nasList.map((n) => (
              <option key={n.id} value={n.id}>{n.name}</option>
            ))}
          </select>
        </div>
        <div className="min-w-[140px]">
          <FieldLabel>Status</FieldLabel>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
            <option value="">Todos</option>
            <option value="pending">Pendente</option>
            <option value="overdue">Vencido</option>
          </select>
        </div>
        <div>
          <FieldLabel>Vencimento de</FieldLabel>
          <input type="date" value={dueFrom} onChange={(e) => setDueFrom(e.target.value)} className={inputClass} />
        </div>
        <div>
          <FieldLabel>Vencimento ate</FieldLabel>
          <input type="date" value={dueTo} onChange={(e) => setDueTo(e.target.value)} className={inputClass} />
        </div>
        <button type="button" onClick={load} className={btnPrimary}>
          Filtrar
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-gray-400" size={32} />
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white px-6 py-12 text-center dark:border-gray-800 dark:bg-[#111111]">
          <p className="text-sm text-gray-500">Nenhuma fatura em aberto encontrada para os filtros selecionados.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <div
              key={String(group.nas_id ?? group.nas_name)}
              className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-gray-50 px-4 py-3 dark:border-gray-800 dark:bg-[#0a0a0a]">
                <h2 className="font-semibold">{group.nas_name || 'Sem NAS'}</h2>
                <div className="flex flex-wrap gap-4 text-sm">
                  <span>
                    Total em aberto:{' '}
                    <strong className="text-[#F97316]">{fmtBRL(group.total_open)}</strong>
                  </span>
                  <span>
                    Total vencido:{' '}
                    <strong className="text-red-500">{fmtBRL(group.total_overdue)}</strong>
                  </span>
                </div>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800">
                    <th className="p-3 text-left font-medium text-gray-500">Cliente</th>
                    <th className="p-3 text-left font-medium text-gray-500">Fatura</th>
                    <th className="p-3 text-left font-medium text-gray-500">Mes de Referencia</th>
                    <th className="p-3 text-right font-medium text-gray-500">Valor</th>
                    <th className="p-3 text-left font-medium text-gray-500">Vencimento</th>
                    <th className="p-3 text-left font-medium text-gray-500">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(group.invoices || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-gray-500">
                        Nenhuma fatura neste NAS
                      </td>
                    </tr>
                  ) : (
                    group.invoices.map((inv) => (
                      <tr key={`${group.nas_id}-${invoiceId(inv)}`} className="border-b border-gray-100 dark:border-gray-800">
                        <td className="p-3 font-medium">{inv.client_name}</td>
                        <td className="p-3 text-gray-500">#{invoiceId(inv)}</td>
                        <td className="p-3">{inv.reference_month}</td>
                        <td className="p-3 text-right">{fmtBRL(invoiceTotal(inv))}</td>
                        <td className="p-3">{fmtDate(inv.due_date)}</td>
                        <td className="p-3">
                          <InvoiceStatusBadge status={inv.status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
