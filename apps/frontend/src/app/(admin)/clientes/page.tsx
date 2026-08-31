'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, Pencil, Trash2, Users, AlertTriangle } from 'lucide-react';
import { getClients, canDeleteClient, deleteClient } from '@/lib/isp-api';
import ClientStatusBadge from '@/components/clients/ClientStatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { hasModulePermission } from '@/lib/permissions';
import { clientFichaPath, defaultClientFichaTab } from '@/lib/client-ficha-tabs';

type ClientRow = {
  id: number;
  name: string;
  cpf_cnpj?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  status: string;
};

type DeleteWarning = {
  client: ClientRow;
  contract_id: number;
  pppoe_username?: string;
};

export default function ClientesPage() {
  const router = useRouter();
  const { permissions, loading: authLoading } = useAuth();
  const canViewClients = hasModulePermission(permissions, 'clients', 'view');
  const canCreateClient = hasModulePermission(permissions, 'clients', 'create');
  const canEditClient = hasModulePermission(permissions, 'clients', 'edit');
  const canDeleteClientPerm = hasModulePermission(permissions, 'clients', 'delete');
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [deleteWarning, setDeleteWarning] = useState<DeleteWarning | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<ClientRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchClients = useCallback(async () => {
    if (!canViewClients) return;
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page, limit: 15 };
      if (statusFilter) params.status = statusFilter;
      if (search) params.search = search;
      const { data } = await getClients(params);
      setClients(data.data);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch {
      setClients([]);
    }
    setLoading(false);
  }, [page, search, statusFilter, canViewClients]);

  useEffect(() => {
    if (!authLoading && !canViewClients) {
      router.replace('/os');
    }
  }, [authLoading, canViewClients, router]);

  useEffect(() => {
    if (!canViewClients) return;
    fetchClients();
  }, [fetchClients, canViewClients]);

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search, statusFilter]);

  const handleDeleteClient = async (client: ClientRow) => {
    try {
      const { data } = await canDeleteClient(client.id);
      if (!data.can_delete) {
        setDeleteWarning({
          client,
          contract_id: data.contract_id,
          pppoe_username: data.pppoe_username,
        });
        return;
      }
      setDeleteConfirm(client);
    } catch {
      alert('Erro ao verificar o cliente');
    }
  };

  const confirmDelete = async () => {
    if (!deleteConfirm) return;
    setDeleting(true);
    try {
      await deleteClient(deleteConfirm.id);
      setDeleteConfirm(null);
      fetchClients();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao excluir');
    } finally {
      setDeleting(false);
    }
  };

  if (authLoading || !canViewClients) return null;

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>
          Clientes
        </h1>
        {canCreateClient && (
        <button type="button" onClick={() => router.push('/clientes/novo')} className="btn-primary">
          <Plus size={16} /> Novo Cliente
        </button>
        )}
      </div>

      <div className="provix-table-wrap">
        <div className="flex gap-3 p-4">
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
        <table className="provix-table">
          <thead>
            <tr>
              <th>Cliente ID</th>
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
                <tr key={i}>
                  <td colSpan={7} className="p-3">
                    <div className="h-4 animate-pulse rounded" style={{ background: 'var(--muted)' }} />
                  </td>
                </tr>
              ))
            ) : clients.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center provix-label">
                  <Users size={40} className="mx-auto mb-2 opacity-50" />
                  Nenhum cliente encontrado
                </td>
              </tr>
            ) : (
              clients.map((c) => (
                <tr key={c.id}>
                  <td className="provix-label whitespace-nowrap">{c.id}</td>
                  <td>
                    <button
                      type="button"
                      onClick={() =>
                        router.push(clientFichaPath(c.id, defaultClientFichaTab(permissions)))
                      }
                      className="font-medium hover:underline"
                      style={{ color: 'var(--foreground)' }}
                    >
                      {c.name}
                    </button>
                  </td>
                  <td className="provix-label">{c.cpf_cnpj || '-'}</td>
                  <td className="provix-label">{c.email || '-'}</td>
                  <td className="provix-label">{c.whatsapp || c.phone || '-'}</td>
                  <td>
                    <ClientStatusBadge status={c.status} />
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      {canEditClient && (
                      <button
                        type="button"
                        onClick={() => router.push(`/clientes/${c.id}/editar`)}
                        className="btn-neutral p-1.5"
                        title="Editar"
                      >
                        <Pencil size={14} />
                      </button>
                      )}
                      {canDeleteClientPerm && (
                      <button
                        type="button"
                        onClick={() => handleDeleteClient(c)}
                        className="rounded-lg p-1.5 text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30"
                        title="Excluir cliente"
                      >
                        <Trash2 size={14} />
                      </button>
                      )}
                    </div>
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

      {deleteWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <div className="mb-4 flex gap-3">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-red-50 dark:bg-red-950/30">
                <AlertTriangle size={20} className="text-[#DC2626]" />
              </div>
              <div>
                <p className="m-0 font-medium text-gray-900 dark:text-gray-100">Nao e possivel excluir</p>
                <p className="mt-1 text-sm text-gray-500">
                  O cliente <strong>{deleteWarning.client.name}</strong> possui contrato ativo{' '}
                  <strong>#{deleteWarning.contract_id}</strong>
                  {deleteWarning.pppoe_username ? ` (${deleteWarning.pppoe_username})` : ''}.
                </p>
                <p className="mt-2 text-sm text-gray-500">
                  Cancele o contrato antes de excluir o cadastro do cliente.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteWarning(null)} className="btn-neutral">
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  const { client, contract_id } = deleteWarning;
                  setDeleteWarning(null);
                  router.push(`/clientes/${client.id}/contratos/${contract_id}`);
                }}
                className="rounded-lg bg-[#F97316] px-4 py-2 text-sm font-medium text-white hover:bg-orange-600"
              >
                Ir para o contrato
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <p className="m-0 font-medium text-gray-900 dark:text-gray-100">Excluir cliente?</p>
            <div className="mt-2 text-sm text-gray-500">
              <strong>{deleteConfirm.name}</strong>
              <br />
              CPF: {deleteConfirm.cpf_cnpj || '-'}
              <span className="mt-2 block text-[#DC2626]">Esta acao nao pode ser desfeita.</span>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteConfirm(null)} className="btn-neutral">
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
              >
                {deleting ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
