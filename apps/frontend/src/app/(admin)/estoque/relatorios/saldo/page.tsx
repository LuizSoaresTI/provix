'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Loader2, Package } from 'lucide-react';
import {
  getStockBalanceReport,
  getStockLocations,
  getStockProducts,
  type StockBalanceRow,
  type StockLocation,
  type StockProduct,
} from '@/lib/stock-api';
import {
  StockFieldLabel,
  stockBtnPrimary,
  stockSelectClass,
} from '@/components/stock/StockUi';
import { useStockPermission } from '@/hooks/useStockPermission';
import { StockAccessDenied } from '@/components/stock/StockAccessDenied';

export default function StockSaldoReportPage() {
  const { canView, loading: permLoading } = useStockPermission();
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [rows, setRows] = useState<StockBalanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [locationId, setLocationId] = useState('');
  const [productId, setProductId] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    Promise.all([getStockLocations(), getStockProducts()])
      .then(([locRes, prodRes]) => {
        setLocations(locRes.data || []);
        setProducts(prodRes.data || []);
      })
      .catch(() => {
        setLocations([]);
        setProducts([]);
      });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, number> = { page, limit: 50 };
      if (locationId) params.location_id = +locationId;
      if (productId) params.product_id = +productId;
      const { data } = await getStockBalanceReport(params);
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
  }, [locationId, productId, page]);

  useEffect(() => {
    load();
  }, [load]);

  const applyFilters = () => {
    setPage(1);
  };

  const belowCount = rows.filter((r) => r.below_minimum).length;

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
        <h1 className="mb-6 text-2xl font-bold">Saldo de Estoque</h1>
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
        <span className="text-gray-700 dark:text-gray-300">Saldo de Estoque</span>
      </div>

      <div className="mb-6 flex items-start gap-3">
        <Package className="mt-1 flex-shrink-0 text-[#DC2626]" size={28} />
        <div>
          <h1 className="text-2xl font-bold">Saldo de Estoque</h1>
          <p className="text-sm text-gray-500">
            Quantidade por local e produto — serializados por itens em estoque, demais por movimentacoes
          </p>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
        <div className="min-w-[200px]">
          <StockFieldLabel>Local</StockFieldLabel>
          <select
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className={stockSelectClass}
          >
            <option value="">Todos</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-[200px]">
          <StockFieldLabel>Produto</StockFieldLabel>
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className={stockSelectClass}
          >
            <option value="">Todos</option>
            {products.map((prod) => (
              <option key={prod.id} value={prod.id}>
                {prod.name}
              </option>
            ))}
          </select>
        </div>
        <button type="button" onClick={applyFilters} className={stockBtnPrimary}>
          Filtrar
        </button>
      </div>

      {belowCount > 0 && !loading && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-600 dark:text-amber-400">
          <AlertTriangle size={16} />
          <span>
            {belowCount} produto(s) nesta pagina com saldo abaixo do minimo configurado
          </span>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-gray-400" size={32} />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white px-6 py-12 text-center dark:border-gray-800 dark:bg-[#111111]">
          <p className="text-sm text-gray-500">Nenhum saldo encontrado para os filtros selecionados.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
                <th className="p-3 text-left font-medium text-gray-500">Local</th>
                <th className="p-3 text-left font-medium text-gray-500">Produto</th>
                <th className="p-3 text-left font-medium text-gray-500">Categoria</th>
                <th className="p-3 text-center font-medium text-gray-500">Tipo</th>
                <th className="p-3 text-right font-medium text-gray-500">Quantidade</th>
                <th className="p-3 text-right font-medium text-gray-500">Minimo</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={`${row.location_id}-${row.product_id}`}
                  className={`border-b border-gray-100 dark:border-gray-800 ${
                    row.below_minimum ? 'bg-red-500/10' : ''
                  }`}
                >
                  <td className="p-3 font-medium">{row.location_name}</td>
                  <td className="p-3">{row.product_name}</td>
                  <td className="p-3 text-gray-500">{row.category || '—'}</td>
                  <td className="p-3 text-center text-xs text-gray-500">
                    {row.tracks_serial ? 'Serial' : 'Quantidade'}
                  </td>
                  <td
                    className={`p-3 text-right font-semibold ${
                      row.below_minimum ? 'text-red-500' : ''
                    }`}
                  >
                    {row.quantity} {row.unit_of_measure}
                    {row.below_minimum && (
                      <AlertTriangle size={14} className="ml-1 inline text-red-500" />
                    )}
                  </td>
                  <td className="p-3 text-right text-gray-500">
                    {row.min_stock_alert != null ? row.min_stock_alert : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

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
