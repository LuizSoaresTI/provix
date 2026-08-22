'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Loader2, PackageSearch } from 'lucide-react';
import {
  getPendingCollectionReport,
  STOCK_ITEM_STATUS_LABELS,
  type PendingCollectionRow,
  type PendingCollectionSort,
} from '@/lib/stock-api';
import { stockBtnPrimary, stockSelectClass } from '@/components/stock/StockUi';
import { useStockPermission } from '@/hooks/useStockPermission';
import { StockAccessDenied } from '@/components/stock/StockAccessDenied';

function fmtDate(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('pt-BR');
}

function ContractStatusBadge({ status }: { status: string }) {
  if (status === 'suspended') {
    return (
      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
        Suspenso
      </span>
    );
  }
  return (
    <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-600 dark:text-red-400">
      Cancelado
    </span>
  );
}

export default function StockPendentesRecolhimentoPage() {
  const { canView, loading: permLoading } = useStockPermission();
  const [rows, setRows] = useState<PendingCollectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [sort, setSort] = useState<PendingCollectionSort>('days_desc');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getPendingCollectionReport({ page, limit: 50, sort });
      setRows(data.rows || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
    } catch {
      setRows([]);
      setTotal(0);
      setTotalPages(1);
    } finally {
      setLoading(false);
    }
  }, [page, sort]);

  useEffect(() => {
    load();
  }, [load]);

  const applySort = (nextSort: PendingCollectionSort) => {
    setSort(nextSort);
    setPage(1);
  };

  if (permLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  if (!canView) {
    return (
      <div>
        <h1 className="mb-6 text-2xl font-bold">Pendentes de Recolhimento</h1>
        <StockAccessDenied />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center gap-2 text-sm text-gray-500">
        <Link href="/estoque/locais" className="text-[#DC2626] hover:underline">
          Estoque
        </Link>
        <span>/</span>
        <span>Relatorios</span>
        <span>/</span>
        <span className="text-gray-700 dark:text-gray-300">Pendentes de Recolhimento</span>
      </div>

      <div className="mb-6 flex items-start gap-3">
        <PackageSearch className="mt-1 flex-shrink-0 text-[#DC2626]" size={28} />
        <div>
          <h1 className="text-2xl font-bold">Pendentes de Recolhimento</h1>
          <p className="text-sm text-gray-500">
            Equipamentos vinculados a contratos cancelados ou suspensos, aguardando devolucao ao
            estoque
          </p>
        </div>
      </div>

      {!loading && total > 0 && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          <AlertTriangle size={16} />
          <span>
            {total} equipamento(s) pendente(s) de recolhimento no provedor
          </span>
        </div>
      )}

      <div className="provix-table-wrap overflow-x-auto">
        <div className="flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[260px]">
          <label className="mb-1 block text-xs font-medium text-gray-500">
            Ordenar por dias desde a mudanca de status
          </label>
          <select
            value={sort}
            onChange={(e) => applySort(e.target.value as PendingCollectionSort)}
            className={stockSelectClass}
          >
            <option value="days_desc">Mais antigo primeiro (mais dias)</option>
            <option value="days_asc">Mais recente primeiro (menos dias)</option>
          </select>
        </div>
        <button type="button" onClick={() => load()} className={stockBtnPrimary}>
          Atualizar
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-gray-400" size={32} />
        </div>
      ) : rows.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm text-gray-500">
            Nenhum equipamento pendente de recolhimento encontrado.
          </p>
        </div>
      ) : (
        <table className="provix-table">
          <thead>
            <tr>
              <th>Produto</th>
              <th>Numero de serie</th>
              <th>Tombamento</th>
              <th>Cliente</th>
              <th>Contrato</th>
              <th>Status contrato</th>
              <th>Status alterado em</th>
              <th className="text-right">Dias</th>
              <th>Status item</th>
              <th>Acao</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.link_id}>
                <td className="font-medium">{row.product_name}</td>
                <td className="font-mono text-xs text-gray-500">
                  {row.serial_number || '—'}
                </td>
                <td className="font-mono text-xs">
                  <Link
                    href={`/estoque/leitura?codigo=${encodeURIComponent(row.tombamento_code)}`}
                    className="text-[#DC2626] hover:underline"
                  >
                    {row.tombamento_code}
                  </Link>
                </td>
                <td>
                  <Link
                    href={`/clientes/${row.client_id}`}
                    className="text-[#DC2626] hover:underline"
                  >
                    {row.client_name}
                  </Link>
                </td>
                <td>
                  <Link
                    href={`/clientes/${row.client_id}/contratos/${row.contract_id}`}
                    className="text-[#DC2626] hover:underline"
                  >
                    #{row.contract_id}
                  </Link>
                </td>
                <td>
                  <ContractStatusBadge status={row.contract_status} />
                </td>
                <td className="text-gray-500">
                  {fmtDate(row.contract_status_changed_at)}
                </td>
                <td className="text-right font-semibold text-amber-600 dark:text-amber-400">
                  {row.days_since_status_change}
                </td>
                <td className="text-gray-500">
                  {STOCK_ITEM_STATUS_LABELS[row.item_status] || row.item_status}
                </td>
                <td>
                  <Link
                    href={`/estoque/leitura?codigo=${encodeURIComponent(row.tombamento_code)}`}
                    className="text-xs font-medium text-[#DC2626] hover:underline"
                  >
                    Registrar devolucao
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm text-gray-500">{total} registro(s)</span>
          <div className="flex gap-1">
            {Array.from({ length: totalPages }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setPage(i + 1)}
                className={`rounded px-3 py-1 text-sm ${
                  page === i + 1
                    ? 'bg-[#DC2626] text-white'
                    : 'border border-gray-200 dark:border-gray-700'
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
