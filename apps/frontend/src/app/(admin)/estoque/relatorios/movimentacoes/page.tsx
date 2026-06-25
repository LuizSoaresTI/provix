'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, Loader2 } from 'lucide-react';
import {
  getStockLocations,
  getStockMovementsReport,
  getStockProducts,
  STOCK_MOVEMENT_TYPE_LABELS,
  type StockLocation,
  type StockMovementRow,
  type StockProduct,
} from '@/lib/stock-api';
import {
  StockFieldLabel,
  stockBtnPrimary,
  stockInputClass,
  stockSelectClass,
} from '@/components/stock/StockUi';
import { useStockPermission } from '@/hooks/useStockPermission';
import { StockAccessDenied } from '@/components/stock/StockAccessDenied';

function fmtDateTime(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('pt-BR');
}

function movementOrigin(row: StockMovementRow): string {
  if (row.origin_location_name) return row.origin_location_name;
  return '—';
}

function movementDestination(row: StockMovementRow): string {
  if (row.destination_technician_name) return `Tecnico: ${row.destination_technician_name}`;
  if (row.destination_location_name) return row.destination_location_name;
  if (row.client_name) return `Cliente: ${row.client_name}`;
  return '—';
}

function movementItemLabel(row: StockMovementRow): string {
  const parts: string[] = [];
  if (row.product_name) parts.push(row.product_name);
  if (row.tombamento_code) parts.push(`Tomb. ${row.tombamento_code}`);
  if (row.serial_number) parts.push(`SN ${row.serial_number}`);
  if (row.quantity && !row.tombamento_code) parts.push(`Qtd ${row.quantity}`);
  return parts.length > 0 ? parts.join(' — ') : '—';
}

export default function StockMovimentacoesReportPage() {
  const { canView, loading: permLoading } = useStockPermission();
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [rows, setRows] = useState<StockMovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [movementType, setMovementType] = useState('');
  const [locationId, setLocationId] = useState('');
  const [productId, setProductId] = useState('');
  const [contractId, setContractId] = useState('');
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
      const params: Record<string, string | number> = { page, limit: 50 };
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      if (movementType) params.movement_type = movementType;
      if (locationId) params.location_id = +locationId;
      if (productId) params.product_id = +productId;
      if (contractId) params.contract_id = +contractId;
      const { data } = await getStockMovementsReport(params);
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
  }, [dateFrom, dateTo, movementType, locationId, productId, contractId, page]);

  useEffect(() => {
    load();
  }, [load]);

  const applyFilters = () => {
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
        <h1 className="mb-6 text-2xl font-bold">Movimentacoes de Estoque</h1>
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
        <span className="text-gray-700 dark:text-gray-300">Movimentacoes</span>
      </div>

      <div className="mb-6 flex items-start gap-3">
        <ArrowLeftRight className="mt-1 flex-shrink-0 text-[#DC2626]" size={28} />
        <div>
          <h1 className="text-2xl font-bold">Historico de Movimentacoes</h1>
          <p className="text-sm text-gray-500">
            Entradas, saidas e transferencias de estoque com filtros por periodo e contrato
          </p>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]">
        <div>
          <StockFieldLabel>Data de</StockFieldLabel>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={stockInputClass}
          />
        </div>
        <div>
          <StockFieldLabel>Data ate</StockFieldLabel>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={stockInputClass}
          />
        </div>
        <div className="min-w-[180px]">
          <StockFieldLabel>Tipo</StockFieldLabel>
          <select
            value={movementType}
            onChange={(e) => setMovementType(e.target.value)}
            className={stockSelectClass}
          >
            <option value="">Todos</option>
            {Object.entries(STOCK_MOVEMENT_TYPE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-[160px]">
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
        <div className="min-w-[160px]">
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
        <div className="min-w-[120px]">
          <StockFieldLabel>Contrato</StockFieldLabel>
          <input
            type="number"
            min={1}
            placeholder="ID"
            value={contractId}
            onChange={(e) => setContractId(e.target.value)}
            className={stockInputClass}
          />
        </div>
        <button type="button" onClick={applyFilters} className={stockBtnPrimary}>
          Filtrar
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-gray-400" size={32} />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white px-6 py-12 text-center dark:border-gray-800 dark:bg-[#111111]">
          <p className="text-sm text-gray-500">Nenhuma movimentacao encontrada para os filtros selecionados.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
                <th className="p-3 text-left font-medium text-gray-500">Data</th>
                <th className="p-3 text-left font-medium text-gray-500">Tipo</th>
                <th className="p-3 text-left font-medium text-gray-500">Produto / Item</th>
                <th className="p-3 text-left font-medium text-gray-500">Origem</th>
                <th className="p-3 text-left font-medium text-gray-500">Destino</th>
                <th className="p-3 text-left font-medium text-gray-500">Responsavel</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-gray-100 dark:border-gray-800">
                  <td className="p-3 whitespace-nowrap text-gray-500">
                    {fmtDateTime(row.occurred_at)}
                  </td>
                  <td className="p-3">
                    {STOCK_MOVEMENT_TYPE_LABELS[row.movement_type] || row.movement_type}
                  </td>
                  <td className="p-3">{movementItemLabel(row)}</td>
                  <td className="p-3 text-gray-500">{movementOrigin(row)}</td>
                  <td className="p-3 text-gray-500">{movementDestination(row)}</td>
                  <td className="p-3 text-gray-500">{row.performed_by_name || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm text-gray-500">{total} movimentacao(oes)</span>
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
