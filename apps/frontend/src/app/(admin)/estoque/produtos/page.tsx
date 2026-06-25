'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Package, Plus } from 'lucide-react';
import {
  getStockProducts,
  inactivateStockProduct,
  updateStockProduct,
  isActiveFlag,
  type StockProduct,
} from '@/lib/stock-api';
import { extractError } from '@/lib/company-finance-utils';
import { useStockPermission } from '@/hooks/useStockPermission';
import {
  StockStatusBadge,
  stockBtnPrimary,
  stockInputClass,
  stockSelectClass,
} from '@/components/stock/StockUi';

export default function StockProdutosPage() {
  const router = useRouter();
  const { canCreate, canEdit, canDelete } = useStockPermission();
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    nome: '',
    categoria: '',
    ativo: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (filters.nome.trim()) params.nome = filters.nome.trim();
      if (filters.categoria.trim()) params.categoria = filters.categoria.trim();
      if (filters.ativo) params.ativo = filters.ativo;

      const { data } = await getStockProducts(params);
      setProducts(data || []);
    } catch {
      setProducts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filters.ativo]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    load();
  };

  const handleToggleActive = async (product: StockProduct) => {
    const active = isActiveFlag(product.is_active);
    const action = active ? 'inativar' : 'reativar';

    if (!window.confirm(`Deseja ${action} o produto "${product.name}"?`)) return;

    try {
      if (active) {
        await inactivateStockProduct(product.id);
      } else {
        await updateStockProduct(product.id, { is_active: true });
      }
      load();
    } catch (err) {
      alert(extractError(err));
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Produtos de Estoque</h1>
        {canCreate && (
        <button
          type="button"
          onClick={() => router.push('/estoque/produtos/novo')}
          className={stockBtnPrimary}
        >
          <Plus size={16} />
          Novo Produto
        </button>
        )}
      </div>

      <form onSubmit={handleSearch} className="mb-4 flex flex-wrap gap-3">
        <input
          value={filters.nome}
          onChange={(e) => setFilters({ ...filters, nome: e.target.value })}
          placeholder="Buscar por nome"
          className={`${stockInputClass} max-w-xs`}
        />
        <input
          value={filters.categoria}
          onChange={(e) => setFilters({ ...filters, categoria: e.target.value })}
          placeholder="Categoria"
          className={`${stockInputClass} max-w-[180px]`}
        />
        <select
          value={filters.ativo}
          onChange={(e) => setFilters({ ...filters, ativo: e.target.value })}
          className={`${stockSelectClass} max-w-[160px]`}
        >
          <option value="">Todos os status</option>
          <option value="ativo">Ativos</option>
          <option value="inativo">Inativos</option>
        </select>
        <button type="submit" className={stockBtnPrimary}>
          Filtrar
        </button>
      </form>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
              <th className="p-3 text-left font-medium text-gray-500">Nome</th>
              <th className="p-3 text-left font-medium text-gray-500">Categoria</th>
              <th className="p-3 text-left font-medium text-gray-500">Fabricante</th>
              <th className="p-3 text-left font-medium text-gray-500">Controle</th>
              <th className="p-3 text-left font-medium text-gray-500">Estoque min.</th>
              <th className="p-3 text-left font-medium text-gray-500">Status</th>
              <th className="p-3 text-left font-medium text-gray-500">Acoes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="p-8 text-center">
                  <Loader2 className="mx-auto animate-spin" size={24} />
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-gray-500">
                  <Package size={40} className="mx-auto mb-2 opacity-50" />
                  Nenhum produto encontrado
                </td>
              </tr>
            ) : (
              products.map((product) => {
                const tracked = product.tracks_serial === true || product.tracks_serial === 1;
                return (
                  <tr
                    key={product.id}
                    className="border-b border-gray-100 last:border-0 dark:border-gray-800"
                  >
                    <td className="p-3 font-medium">{product.name}</td>
                    <td className="p-3 text-gray-500">{product.category || '-'}</td>
                    <td className="p-3 text-gray-500">{product.manufacturer || '-'}</td>
                    <td className="p-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          tracked
                            ? 'bg-blue-500/15 text-blue-400'
                            : 'bg-amber-500/15 text-amber-400'
                        }`}
                      >
                        {tracked ? 'Rastreado' : 'Por quantidade'}
                      </span>
                    </td>
                    <td className="p-3 text-gray-500">
                      {product.min_stock_alert ?? '-'}
                    </td>
                    <td className="p-3">
                      <StockStatusBadge active={isActiveFlag(product.is_active)} />
                    </td>
                    <td className="p-3">
                      <div className="flex gap-3">
                        {canEdit && (
                        <button
                          type="button"
                          onClick={() => router.push(`/estoque/produtos/${product.id}/editar`)}
                          className="text-xs text-[#DC2626] hover:underline"
                        >
                          Editar
                        </button>
                        )}
                        {isActiveFlag(product.is_active) ? (
                          canDelete && (
                            <button
                              type="button"
                              onClick={() => handleToggleActive(product)}
                              className="text-xs text-gray-400 hover:underline"
                            >
                              Inativar
                            </button>
                          )
                        ) : (
                          canEdit && (
                            <button
                              type="button"
                              onClick={() => handleToggleActive(product)}
                              className="text-xs text-gray-400 hover:underline"
                            >
                              Reativar
                            </button>
                          )
                        )}
                        {!canEdit && !canDelete && (
                          <span className="text-xs text-gray-500">-</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
