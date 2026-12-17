'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  IoAddOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoDownloadOutline,
  IoPencilOutline,
  IoPeopleOutline,
  IoSearchOutline,
  IoSyncOutline,
  IoTrashOutline,
  IoWarningOutline,
} from 'react-icons/io5';
import * as XLSX from 'xlsx';
import {
  getClients,
  getClientStats,
  getDashboardMetrics,
  canDeleteClient,
  deleteClient,
} from '@/lib/isp-api';
import ClientStatusBadge from '@/components/clients/ClientStatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { hasModulePermission } from '@/lib/permissions';
import { clientFichaPath, defaultClientFichaTab } from '@/lib/client-ficha-tabs';
import { initials } from '@/lib/dashboard-utils';
import { formatCpfCnpj } from '@/lib/portal-utils';

type ClientRow = {
  id: number;
  name: string;
  cpf_cnpj?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  status: string;
};

type ClientStats = {
  total: number;
  active: number;
  inactive: number;
  suspended: number;
  cancelled: number;
};

type DeleteWarning = {
  client: ClientRow;
  contract_id: number;
  pppoe_username?: string;
};

const PAGE_LIMIT = 10;

function formatInt(value: number) {
  return new Intl.NumberFormat('pt-BR').format(value);
}

function formatDocument(value?: string): string {
  if (!value) return '—';
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11 || digits.length === 14) {
    return formatCpfCnpj(digits);
  }
  return value;
}

function buildPaginationItems(current: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const items: Array<number | 'ellipsis'> = [1];
  if (current > 3) items.push('ellipsis');

  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);
  for (let p = start; p <= end; p++) {
    items.push(p);
  }

  if (current < totalPages - 2) items.push('ellipsis');
  items.push(totalPages);
  return items;
}

export default function ClientesPage() {
  const router = useRouter();
  const { permissions, loading: authLoading } = useAuth();
  const canViewClients = hasModulePermission(permissions, 'clients', 'view');
  const canCreateClient = hasModulePermission(permissions, 'clients', 'create');
  const canEditClient = hasModulePermission(permissions, 'clients', 'edit');
  const canDeleteClientPerm = hasModulePermission(permissions, 'clients', 'delete');

  const [clients, setClients] = useState<ClientRow[]>([]);
  const [stats, setStats] = useState<ClientStats>({
    total: 0,
    active: 0,
    inactive: 0,
    suspended: 0,
    cancelled: 0,
  });
  const [newClientsMonth, setNewClientsMonth] = useState<number>(0);

  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [deleteWarning, setDeleteWarning] = useState<DeleteWarning | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<ClientRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchStats = useCallback(async () => {
    if (!canViewClients) return;
    try {
      const [statsRes, metricsRes] = await Promise.allSettled([
        getClientStats(),
        getDashboardMetrics(),
      ]);
      if (statsRes.status === 'fulfilled' && statsRes.value.data) {
        const s = statsRes.value.data;
        setStats({
          total: Number(s.total) || 0,
          active: Number(s.active) || 0,
          inactive: Number(s.inactive) || 0,
          suspended: Number(s.suspended) || 0,
          cancelled: Number(s.cancelled) || 0,
        });
      }
      if (metricsRes.status === 'fulfilled' && metricsRes.value.data) {
        setNewClientsMonth(Number(metricsRes.value.data.new_clients_month) || 0);
      }
    } catch {
      // mantém estado atual
    }
  }, [canViewClients]);

  const fetchClients = useCallback(async () => {
    if (!canViewClients) return;
    setLoading(true);
    try {
      const params: Record<string, string | number> = {
        page,
        limit: PAGE_LIMIT,
        status: statusFilter || 'all',
      };
      if (debouncedSearch) params.search = debouncedSearch;
      const { data } = await getClients(params);
      setClients(Array.isArray(data.data) ? data.data : []);
      setTotal(Number(data.total) || 0);
      setTotalPages(Number(data.totalPages) || 0);
    } catch {
      setClients([]);
      setTotal(0);
      setTotalPages(0);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, canViewClients]);

  useEffect(() => {
    if (!authLoading && !canViewClients) {
      router.replace('/os');
    }
  }, [authLoading, canViewClients, router]);

  useEffect(() => {
    if (!canViewClients) return;
    fetchStats();
  }, [fetchStats, canViewClients]);

  useEffect(() => {
    if (!canViewClients) return;
    fetchClients();
  }, [fetchClients, canViewClients]);

  const handleStatusChange = (nextStatus: string) => {
    setStatusFilter(nextStatus);
    setPage(1);
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const params: Record<string, string | number> = {
        page: 1,
        limit: 5000,
        status: statusFilter || 'all',
      };
      if (debouncedSearch) params.search = debouncedSearch;
      const { data } = await getClients(params);
      const rows: ClientRow[] = Array.isArray(data.data) ? data.data : clients;

      const sheetData = rows.map((c) => ({
        ID: c.id,
        Cliente: c.name,
        'CPF / CNPJ': formatDocument(c.cpf_cnpj),
        'E-mail': c.email || '',
        Telefone: c.whatsapp || c.phone || '',
        Status: c.status,
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(sheetData);
      XLSX.utils.book_append_sheet(wb, ws, 'Clientes');
      const today = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `clientes-${today}.xlsx`);
    } catch {
      alert('Não foi possível exportar a lista de clientes.');
    } finally {
      setExporting(false);
    }
  };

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
      fetchStats();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao excluir');
    } finally {
      setDeleting(false);
    }
  };

  const activePct =
    stats.total > 0 ? Math.min(100, Math.round((stats.active / stats.total) * 100)) : 0;

  const statusPills = useMemo(() => {
    const list = [
      { value: '', label: 'Todos', count: stats.total },
      { value: 'active', label: 'Ativos', count: stats.active },
      { value: 'suspended', label: 'Suspensos', count: stats.suspended },
      { value: 'inactive', label: 'Inativos', count: stats.inactive },
    ];
    if (stats.cancelled > 0) {
      list.push({ value: 'cancelled', label: 'Cancelados', count: stats.cancelled });
    }
    return list;
  }, [stats]);

  const paginationItems = useMemo(
    () => buildPaginationItems(page, totalPages),
    [page, totalPages],
  );

  const startItem = total === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const endItem = Math.min(page * PAGE_LIMIT, total);

  if (authLoading || !canViewClients) return null;

  return (
    <div className="space-y-5">
      {/* Subtítulo + ações rápidas da página */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-gray-500 dark:text-white/50">
          Base de assinantes
        </p>

        <div className="flex items-center gap-2">
          {canCreateClient && (
            <button
              type="button"
              onClick={() => router.push('/clientes/novo')}
              className="btn-primary !px-4 !py-2 !text-xs font-semibold xl:hidden"
            >
              <IoAddOutline size={15} />
              Novo Cliente
            </button>
          )}
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="btn-neutral !px-4 !py-2 !text-xs font-semibold disabled:opacity-60"
          >
            {exporting ? (
              <IoSyncOutline size={15} className="animate-spin" />
            ) : (
              <IoDownloadOutline size={15} />
            )}
            {exporting ? 'Exportando...' : 'Exportar'}
          </button>
        </div>
      </div>

      {/* Bento Row: 3 Cards KPI + Filtro de Status */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Card 1: Hero Preto Fosco — Total de Clientes */}
        <section className="relative flex flex-col justify-between overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#111215] p-6 text-white shadow-[0_10px_28px_rgba(17,18,21,0.12)] lg:col-span-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/65">
            Total de Clientes
          </div>

          <div className="mt-3 text-[38px] font-bold leading-none tracking-tight text-white tabular-nums">
            {formatInt(stats.total)}
          </div>

          <div className="mt-4">
            <span className="inline-flex items-center rounded-full bg-primary/20 px-2.5 py-1 text-[11px] font-semibold text-red-300">
              {newClientsMonth > 0
                ? `+${formatInt(newClientsMonth)} este mês`
                : '0 novos este mês'}
            </span>
          </div>
        </section>

        {/* Card 2: Clientes Ativos */}
        <section className="provix-panel flex flex-col justify-between !p-6 lg:col-span-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-gray-800 dark:text-white/85">
            Clientes Ativos
          </div>

          <div className="mt-3 text-[38px] font-bold leading-none tracking-tight text-gray-900 tabular-nums dark:text-white">
            {formatInt(stats.active)}
          </div>

          <div className="mt-4 flex items-center gap-2 text-xs font-medium text-gray-500 dark:text-white/55">
            <svg width="16" height="16" viewBox="0 0 20 20" className="-rotate-90 flex-shrink-0">
              <circle
                cx="10"
                cy="10"
                r="7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                className="text-gray-200 dark:text-white/15"
              />
              <circle
                cx="10"
                cy="10"
                r="7"
                fill="none"
                stroke="#10B981"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 7}
                strokeDashoffset={2 * Math.PI * 7 * (1 - activePct / 100)}
              />
            </svg>
            <span>{activePct}% da base ativa</span>
          </div>
        </section>

        {/* Card 3: Filtrar Status */}
        <section className="provix-panel flex flex-col justify-between !p-6 lg:col-span-6">
          <div className="text-[11px] font-bold uppercase tracking-wider text-gray-800 dark:text-white/85">
            Filtrar Status
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {statusPills.map((pill) => {
              const active = statusFilter === pill.value;
              return (
                <button
                  key={pill.value || 'all'}
                  type="button"
                  onClick={() => handleStatusChange(pill.value)}
                  className={`rounded-full px-4 py-2 text-xs font-semibold transition-all tabular-nums ${
                    active
                      ? 'bg-[#111215] text-white shadow-sm dark:bg-white dark:text-[#111215]'
                      : 'border border-black/[0.08] bg-white text-gray-700 hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/80 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  {pill.label} ({formatInt(pill.count)})
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Card principal da tabela */}
      <section className="provix-table-wrap">
        {/* Toolbar interna */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07]">
          <div className="relative w-full max-w-[360px] flex-1">
            <IoSearchOutline
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              data-case="preserve"
              placeholder="Buscar por nome, CPF/CNPJ, e-mail ou telefone..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full rounded-xl border border-black/[0.08] bg-white py-2 pl-9 pr-8 text-[13px] text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-black/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/35 dark:focus:border-white/25"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-gray-400 hover:text-gray-700 dark:hover:text-white"
              >
                <IoCloseOutline size={15} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) => handleStatusChange(e.target.value)}
              aria-label="Filtrar por status"
              className="rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs font-medium text-gray-700 outline-none transition-colors hover:border-black/20 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/85"
            >
              <option value="">Todos</option>
              <option value="active">Ativo</option>
              <option value="suspended">Suspenso</option>
              <option value="inactive">Inativo</option>
              <option value="cancelled">Cancelado</option>
            </select>

            <span className="rounded-full border border-black/[0.08] bg-[#F9FAFB] px-3.5 py-2 text-xs font-semibold text-gray-700 tabular-nums dark:border-white/10 dark:bg-white/[0.05] dark:text-white/80">
              {formatInt(total)} {total === 1 ? 'cliente' : 'clientes'}
            </span>
          </div>
        </div>

        {/* Tabela */}
        <div className="overflow-x-auto">
          <table className="provix-table">
            <thead>
              <tr>
                <th className="!pl-5">ID</th>
                <th>Cliente</th>
                <th>CPF / CNPJ</th>
                <th>E-mail</th>
                <th>Telefone</th>
                <th>Status</th>
                <th className="!pr-5 !text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="!px-5 !py-3.5">
                      <div className="h-5 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" />
                    </td>
                  </tr>
                ))
              ) : clients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center">
                    <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F5F6F8] text-gray-400 dark:bg-white/[0.06]">
                      <IoPeopleOutline size={22} />
                    </div>
                    <p className="text-sm font-medium text-gray-500 dark:text-white/55">
                      Nenhum cliente encontrado
                    </p>
                  </td>
                </tr>
              ) : (
                clients.map((c) => (
                  <tr key={c.id}>
                    <td className="!pl-5 whitespace-nowrap text-xs font-medium text-gray-500 tabular-nums dark:text-white/50">
                      {c.id}
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() =>
                          router.push(clientFichaPath(c.id, defaultClientFichaTab(permissions)))
                        }
                        className="group flex items-center gap-3 text-left"
                      >
                        <span className="provix-avatar-sm !h-8 !w-8 !text-[11px]">
                          {initials(c.name || '?')}
                        </span>
                        <span className="text-[13px] font-semibold text-gray-900 transition-colors group-hover:text-primary-ink dark:text-white">
                          {c.name}
                        </span>
                      </button>
                    </td>
                    <td className="whitespace-nowrap text-xs font-medium text-gray-600 tabular-nums dark:text-white/65">
                      {formatDocument(c.cpf_cnpj)}
                    </td>
                    <td className="max-w-[240px] truncate text-xs text-gray-600 dark:text-white/65">
                      {c.email || '—'}
                    </td>
                    <td className="whitespace-nowrap text-xs text-gray-600 tabular-nums dark:text-white/65">
                      {c.whatsapp || c.phone || '—'}
                    </td>
                    <td>
                      <ClientStatusBadge status={c.status} />
                    </td>
                    <td className="!pr-5">
                      <div className="flex items-center justify-end gap-1">
                        {canEditClient && (
                          <button
                            type="button"
                            onClick={() => router.push(`/clientes/${c.id}/editar`)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-[#F3F4F6] hover:text-gray-900 dark:text-white/55 dark:hover:bg-white/[0.08] dark:hover:text-white"
                            title="Editar cliente"
                            aria-label={`Editar ${c.name}`}
                          >
                            <IoPencilOutline size={16} />
                          </button>
                        )}
                        {canDeleteClientPerm && (
                          <button
                            type="button"
                            onClick={() => handleDeleteClient(c)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-white/55 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                            title="Excluir cliente"
                            aria-label={`Excluir ${c.name}`}
                          >
                            <IoTrashOutline size={16} />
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

        {/* Rodapé com contagem e paginação circular */}
        {!loading && total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] px-5 py-3.5 dark:border-white/[0.07]">
            <span className="text-xs font-medium text-gray-500 tabular-nums dark:text-white/50">
              Mostrando {formatInt(startItem)}–{formatInt(endItem)} de {formatInt(total)} clientes
            </span>

            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Página anterior"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-white text-gray-600 transition-colors hover:bg-[#F5F6F8] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/75"
                >
                  <IoChevronBackOutline size={14} />
                </button>

                {paginationItems.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span
                      key={`e-${idx}`}
                      className="px-1.5 text-xs font-medium text-gray-400 dark:text-white/40"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setPage(item)}
                      className={`flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-xs font-semibold transition-colors tabular-nums ${
                        page === item
                          ? 'bg-[#111215] text-white dark:bg-white dark:text-[#111215]'
                          : 'border border-black/[0.08] bg-white text-gray-700 hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.05] dark:text-white/80 dark:hover:bg-white/10'
                      }`}
                    >
                      {item}
                    </button>
                  ),
                )}

                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Próxima página"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-white text-gray-600 transition-colors hover:bg-[#F5F6F8] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/75"
                >
                  <IoChevronForwardOutline size={14} />
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Modal: aviso de contrato ativo */}
      {deleteWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <div className="mb-4 flex gap-3">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400">
                <IoWarningOutline size={20} />
              </div>
              <div>
                <p className="m-0 text-sm font-semibold text-gray-900 dark:text-white">
                  Não é possível excluir
                </p>
                <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-white/60">
                  O cliente <strong className="text-gray-800 dark:text-white">{deleteWarning.client.name}</strong> possui
                  contrato ativo <strong>#{deleteWarning.contract_id}</strong>
                  {deleteWarning.pppoe_username ? ` (${deleteWarning.pppoe_username})` : ''}.
                </p>
                <p className="mt-2 text-xs text-gray-500 dark:text-white/60">
                  Cancele o contrato antes de excluir o cadastro do cliente.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteWarning(null)}
                className="btn-neutral !px-4 !py-2 !text-xs"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  const { client, contract_id } = deleteWarning;
                  setDeleteWarning(null);
                  router.push(`/clientes/${client.id}/contratos/${contract_id}`);
                }}
                className="btn-primary !px-4 !py-2 !text-xs"
              >
                Ir para o contrato
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: confirmação de exclusão */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <p className="m-0 text-sm font-semibold text-gray-900 dark:text-white">
              Excluir cliente?
            </p>
            <div className="mt-2 text-xs leading-relaxed text-gray-500 dark:text-white/60">
              <strong className="text-gray-900 dark:text-white">{deleteConfirm.name}</strong>
              <br />
              CPF/CNPJ: {formatDocument(deleteConfirm.cpf_cnpj)}
              <span className="mt-2 block font-medium text-red-600 dark:text-red-400">
                Esta ação não pode ser desfeita.
              </span>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="btn-neutral !px-4 !py-2 !text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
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
