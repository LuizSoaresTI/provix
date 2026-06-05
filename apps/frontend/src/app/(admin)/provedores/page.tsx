'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, Pencil, Building2 } from 'lucide-react';
import { getProviders, updateProviderStatus, ProvidersFilters } from '@/lib/providers-api';
import ProviderStatusBadge from '@/components/providers/ProviderStatusBadge';
import { Provider } from '@/types';

export default function ProvedoresPage() {
  const router = useRouter();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchProviders = useCallback(async () => {
    setLoading(true);
    try {
      const filters: ProvidersFilters = { page, limit: 10 };
      if (statusFilter) filters.status = statusFilter;
      if (search) filters.search = search;
      const { data } = await getProviders(filters);
      setProviders(data.data);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (e) {}
    setLoading(false);
  }, [page, search, statusFilter]);

  useEffect(() => { fetchProviders(); }, [fetchProviders]);

  useEffect(() => {
    const timer = setTimeout(() => { setPage(1); fetchProviders(); }, 400);
    return () => clearTimeout(timer);
  }, [search, statusFilter]);

  const handleStatusChange = async (id: string, status: string) => {
    await updateProviderStatus(id, status);
    fetchProviders();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Provedores</h1>
        <button
          onClick={() => router.push('/provedores/novo')}
          className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium transition-colors"
        >
          <Plus size={16} /> Novo Provedor
        </button>
      </div>

      <div className="flex gap-3 mb-4">
        <div className="relative flex-1 max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Buscar por nome..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-md border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-md border border-border bg-background text-foreground text-sm"
        >
          <option value="">Todos</option>
          <option value="trial">Trial</option>
          <option value="active">Ativo</option>
          <option value="suspended">Suspenso</option>
          <option value="cancelled">Cancelado</option>
        </select>
      </div>

      <div className="border border-border rounded-lg bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <th className="text-left p-3 font-medium text-muted-foreground">Nome</th>
              <th className="text-left p-3 font-medium text-muted-foreground">CNPJ</th>
              <th className="text-left p-3 font-medium text-muted-foreground">Status</th>
              <th className="text-left p-3 font-medium text-muted-foreground">Plano</th>
              <th className="text-left p-3 font-medium text-muted-foreground">Cadastro</th>
              <th className="text-left p-3 font-medium text-muted-foreground">Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-border">
                  <td colSpan={6} className="p-3"><div className="h-4 bg-muted rounded animate-pulse"></div></td>
                </tr>
              ))
            ) : providers.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-muted-foreground">
                  <Building2 size={40} className="mx-auto mb-2 opacity-50" />
                  Nenhum provedor encontrado
                </td>
              </tr>
            ) : (
              providers.map((p) => (
                <tr key={p.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                  <td className="p-3">
                    <button onClick={() => router.push(`/provedores/${p.id}`)} className="font-medium text-primary hover:underline">
                      {p.company_name}
                    </button>
                  </td>
                  <td className="p-3 text-muted-foreground">{p.cnpj || '-'}</td>
                  <td className="p-3"><ProviderStatusBadge status={p.status} /></td>
                  <td className="p-3">{p.saasPlan?.name || '-'}</td>
                  <td className="p-3 text-muted-foreground">
                    {new Date(p.created_at).toLocaleDateString('pt-BR')}
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <button onClick={() => router.push(`/provedores/${p.id}/editar`)} className="p-1 hover:bg-accent rounded" title="Editar">
                        <Pencil size={14} />
                      </button>
                      <select
                        value=""
                        onChange={(e) => { if (e.target.value) handleStatusChange(p.id, e.target.value); }}
                        className="text-xs border border-border rounded px-1 py-0.5 bg-background"
                      >
                        <option value="">Status...</option>
                        <option value="active">Ativar</option>
                        <option value="suspended">Suspender</option>
                        <option value="cancelled">Cancelar</option>
                      </select>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4">
          <span className="text-sm text-muted-foreground">{total} provedor(es) encontrado(s)</span>
          <div className="flex gap-1">
            {Array.from({ length: totalPages }, (_, i) => (
              <button
                key={i}
                onClick={() => setPage(i + 1)}
                className={`px-3 py-1 rounded text-sm ${page === i + 1 ? 'bg-primary text-white' : 'bg-muted hover:bg-accent'}`}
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
