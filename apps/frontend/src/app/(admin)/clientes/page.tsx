'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, Pencil, Users } from 'lucide-react';
import { getClients } from '@/lib/isp-api';
import ClientStatusBadge from '@/components/clients/ClientStatusBadge';

export default function ClientesPage() {
  const router = useRouter();
  const [clients, setClients] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const fetch = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = { page, limit: 15 };
      if (statusFilter) params.status = statusFilter;
      if (search) params.search = search;
      const { data } = await getClients(params);
      setClients(data.data);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (e) {}
    setLoading(false);
  }, [page, search, statusFilter]);

  useEffect(() => { fetch(); }, [fetch]);
  useEffect(() => {
    const t = setTimeout(() => { setPage(1); fetch(); }, 400);
    return () => clearTimeout(t);
  }, [search, statusFilter]);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>Clientes</h1>
        <button type="button" onClick={() => router.push('/clientes/novo')} className="btn-primary">
          <Plus size={16} /> Novo Cliente
        </button>
      </div>

      <div className="mb-4 flex gap-3">
        <div className="relative max-w-sm flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 provix-label" />
          <input
            type="text"
            placeholder="Buscar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            style={{ background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border px-3 py-2 text-sm"
          style={{ background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
        >
          <option value="">Todos</option>
          <option value="active">Ativo</option>
          <option value="inactive">Inativo</option>
          <option value="suspended">Suspenso</option>
          <option value="cancelled">Cancelado</option>
        </select>
      </div>

      <div className="provix-table-wrap">
        <table className="provix-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>CPF/CNPJ</th>
              <th>E-mail</th>
              <th>Telefone</th>
              <th>Status</th>
              <th>Acoes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i}><td colSpan={6} className="p-3"><div className="h-4 animate-pulse rounded" style={{ background: 'var(--muted)' }} /></td></tr>
              ))
            ) : clients.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center provix-label">
                  <Users size={40} className="mx-auto mb-2 opacity-50" />
                  Nenhum cliente encontrado
                </td>
              </tr>
            ) : (
              clients.map((c) => (
                <tr key={c.id}>
                  <td>
                    <button
                      type="button"
                      onClick={() => router.push(`/clientes/${c.id}`)}
                      className="font-medium hover:underline"
                      style={{ color: 'var(--foreground)' }}
                    >
                      {c.name}
                    </button>
                  </td>
                  <td className="provix-label">{c.cpf_cnpj || '-'}</td>
                  <td className="provix-label">{c.email || '-'}</td>
                  <td className="provix-label">{c.whatsapp || c.phone || '-'}</td>
                  <td><ClientStatusBadge status={c.status} /></td>
                  <td>
                    <button type="button" onClick={() => router.push(`/clientes/${c.id}/editar`)} className="btn-neutral p-1.5">
                      <Pencil size={14} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm provix-label">{total} cliente(s)</span>
          <div className="flex gap-1">
            {Array.from({ length: totalPages }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setPage(i + 1)}
                className={`rounded px-3 py-1 text-sm ${page === i + 1 ? 'btn-primary' : 'btn-neutral'}`}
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
