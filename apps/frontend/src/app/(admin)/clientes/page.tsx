'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, Pencil, Users } from 'lucide-react';
import { getClients, removeClient } from '@/lib/isp-api';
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
  useEffect(() => { const t = setTimeout(() => { setPage(1); fetch(); }, 400); return () => clearTimeout(t); }, [search, statusFilter]);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Clientes</h1>
        <button onClick={() => router.push('/clientes/novo')} className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium">
          <Plus size={16} /> Novo Cliente
        </button>
      </div>
      <div className="flex gap-3 mb-4">
        <div className="relative flex-1 max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input type="text" placeholder="Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-md border border-border bg-background text-sm">
          <option value="">Todos</option>
          <option value="active">Ativo</option>
          <option value="inactive">Inativo</option>
          <option value="suspended">Suspenso</option>
          <option value="cancelled">Cancelado</option>
        </select>
      </div>
      <div className="border border-border rounded-lg bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-border bg-muted/50">
            <th className="text-left p-3 font-medium text-muted-foreground">Nome</th>
            <th className="text-left p-3 font-medium text-muted-foreground">CPF/CNPJ</th>
            <th className="text-left p-3 font-medium text-muted-foreground">E-mail</th>
            <th className="text-left p-3 font-medium text-muted-foreground">Telefone</th>
            <th className="text-left p-3 font-medium text-muted-foreground">Status</th>
            <th className="text-left p-3 font-medium text-muted-foreground">Ações</th>
          </tr></thead>
          <tbody>
            {loading ? Array.from({length:5}).map((_,i) => <tr key={i} className="border-b border-border"><td colSpan={6} className="p-3"><div className="h-4 bg-muted rounded animate-pulse"></div></td></tr>) :
            clients.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-muted-foreground"><Users size={40} className="mx-auto mb-2 opacity-50" />Nenhum cliente encontrado</td></tr> :
            clients.map((c) => (
              <tr key={c.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                <td className="p-3"><button onClick={() => router.push(`/clientes/${c.id}`)} className="font-medium text-primary hover:underline">{c.name}</button></td>
                <td className="p-3 text-muted-foreground">{c.cpf_cnpj || '-'}</td>
                <td className="p-3 text-muted-foreground">{c.email || '-'}</td>
                <td className="p-3 text-muted-foreground">{c.whatsapp || c.phone || '-'}</td>
                <td className="p-3"><ClientStatusBadge status={c.status} /></td>
                <td className="p-3 flex gap-2">
                  <button onClick={() => router.push(`/clientes/${c.id}/editar`)} className="p-1 hover:bg-accent rounded"><Pencil size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && <div className="flex items-center justify-between mt-4">
        <span className="text-sm text-muted-foreground">{total} cliente(s)</span>
        <div className="flex gap-1">{Array.from({length: totalPages}, (_,i) => <button key={i} onClick={() => setPage(i+1)} className={`px-3 py-1 rounded text-sm ${page===i+1?'bg-primary text-white':'bg-muted hover:bg-accent'}`}>{i+1}</button>)}</div>
      </div>}
    </div>
  );
}
