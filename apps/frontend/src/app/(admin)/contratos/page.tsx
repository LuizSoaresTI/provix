'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  IoAddOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoDocumentTextOutline,
  IoPencilOutline,
  IoSearchOutline,
  IoSyncOutline,
  IoTrashOutline,
} from 'react-icons/io5';
import {
  deleteContract,
  getContractOpenInvoices,
  getContracts,
} from '@/lib/isp-api';
import ContractStatusBadge from '@/components/contracts/ContractStatusBadge';
import { fmtCurrency, initials } from '@/lib/dashboard-utils';

type ContractRow = {
  id: number;
  client_id: number;
  client_name?: string | null;
  plan_name?: string | null;
  price: number | string;
  due_day: number;
  pppoe_username?: string | null;
  status: string;
};

type OpenInvoice = {
  id: number;
  due_date?: string | null;
  total: number;
  status: string;
};

const PAGE_LIMIT = 15;

const INVOICE_STATUS: Record<string, string> = {
  pending: 'Pendente',
  overdue: 'Vencida',
  open: 'Aberta',
};

function formatInt(value: number) {
  return new Intl.NumberFormat('pt-BR').format(value);
}

function formatDue(value: unknown): string {
  if (!value) return '—';
  const raw = String(value).slice(0, 10);
  const [year, month, day] = raw.split('-');
  if (!year || !month || !day) return raw;
  return `${day}/${month}/${year}`;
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

export default function ContratosPage() {
  const router = useRouter();
  const [contracts, setContracts] = useState<ContractRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Modal de exclusão segura
  const [deleteTarget, setDeleteTarget] = useState<ContractRow | null>(null);
  const [openInvoices, setOpenInvoices] = useState<OpenInvoice[] | null>(null);
  const [invoicesError, setInvoicesError] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchContracts = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page, limit: PAGE_LIMIT };
      if (statusFilter) params.status = statusFilter;
      if (debouncedSearch) params.search = debouncedSearch;
      const { data } = await getContracts(params);
      setContracts(Array.isArray(data?.data) ? data.data : []);
      setTotal(Number(data?.total) || 0);
      setTotalPages(Number(data?.totalPages) || 0);
    } catch {
      setContracts([]);
      setTotal(0);
      setTotalPages(0);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, debouncedSearch]);

  useEffect(() => {
    fetchContracts();
  }, [fetchContracts]);

  const openDeleteModal = (contract: ContractRow) => {
    setDeleteTarget(contract);
    setDeleteReason('');
    setOpenInvoices(null);
    setInvoicesError('');
    getContractOpenInvoices(contract.id)
      .then((r) => setOpenInvoices(Array.isArray(r.data) ? r.data : []))
      .catch((err) => {
        setOpenInvoices([]);
        const msg = err?.response?.data?.message;
        setInvoicesError(
          Array.isArray(msg) ? msg.join(' ') : msg || 'Não foi possível verificar as faturas.',
        );
      });
  };

  const blockedByStatus =
    deleteTarget?.status === 'active' || deleteTarget?.status === 'suspended';
  const hasOpenInvoices = (openInvoices?.length || 0) > 0;

  const confirmDelete = async () => {
    if (!deleteTarget || !deleteReason.trim() || blockedByStatus || hasOpenInvoices || deleting) {
      return;
    }
    setDeleting(true);
    try {
      await deleteContract(deleteTarget.id, deleteReason.trim());
      setDeleteTarget(null);
      fetchContracts();
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      alert(Array.isArray(msg) ? msg.join(' ') : msg || 'Erro ao excluir contrato');
    } finally {
      setDeleting(false);
    }
  };

  const paginationItems = useMemo(
    () => buildPaginationItems(page, totalPages),
    [page, totalPages],
  );

  const startItem = total === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const endItem = Math.min(page * PAGE_LIMIT, total);

  const openContractHref = (c: ContractRow) =>
    c.client_id ? `/clientes/${c.client_id}/contratos/${c.id}` : `/contratos`;

  return (
    <div className="space-y-4">
      {/* Breadcrumb + ação responsiva em telas < xl */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs font-medium text-gray-400 dark:text-white/45"
        >
          <span>Contratos</span>
          <span>/</span>
          <span className="font-semibold text-gray-800 dark:text-white">Lista de Contratos</span>
        </nav>

        <button
          type="button"
          onClick={() => router.push('/contratos/novo')}
          className="btn-primary !px-4 !py-2 !text-xs font-semibold xl:hidden"
        >
          <IoAddOutline size={15} />
          Novo Contrato
        </button>
      </div>

      {/* Card principal da tabela */}
      <section className="provix-table-wrap">
        {/* Toolbar interna */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07]">
          <div className="relative w-full max-w-[380px] flex-1">
            <IoSearchOutline
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              data-case="preserve"
              placeholder="Buscar por cliente, plano, PPPoE ou vencimento..."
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
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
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
              {formatInt(total)} {total === 1 ? 'contrato' : 'contratos'}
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
                <th>Plano</th>
                <th>Preço</th>
                <th>Venc.</th>
                <th>PPPoE</th>
                <th>Status</th>
                <th className="!pr-5 !text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="!px-5 !py-3.5">
                      <div className="h-5 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" />
                    </td>
                  </tr>
                ))
              ) : contracts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center">
                    <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F5F6F8] text-gray-400 dark:bg-white/[0.06]">
                      <IoDocumentTextOutline size={22} />
                    </div>
                    <p className="text-sm font-medium text-gray-500 dark:text-white/55">
                      Nenhum contrato encontrado
                    </p>
                  </td>
                </tr>
              ) : (
                contracts.map((c) => (
                  <tr key={c.id}>
                    <td className="!pl-5 whitespace-nowrap text-xs font-medium text-gray-500 tabular-nums dark:text-white/50">
                      {c.id}
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => router.push(openContractHref(c))}
                        className="group flex items-center gap-3 text-left"
                      >
                        <span className="provix-avatar-sm !h-8 !w-8 !text-[11px]">
                          {initials(c.client_name || '?')}
                        </span>
                        <span className="text-[13px] font-semibold text-gray-900 transition-colors group-hover:text-primary-ink dark:text-white">
                          {c.client_name || '—'}
                        </span>
                      </button>
                    </td>
                    <td className="whitespace-nowrap text-xs font-medium text-gray-700 dark:text-white/75">
                      {c.plan_name || '—'}
                    </td>
                    <td className="whitespace-nowrap text-xs font-semibold text-gray-800 tabular-nums dark:text-white/85">
                      {fmtCurrency(Number(c.price || 0))}
                    </td>
                    <td className="whitespace-nowrap text-xs text-gray-600 tabular-nums dark:text-white/65">
                      Dia {c.due_day}
                    </td>
                    <td className="whitespace-nowrap text-xs font-medium text-gray-600 dark:text-white/65">
                      {c.pppoe_username || '—'}
                    </td>
                    <td>
                      <ContractStatusBadge status={c.status} />
                    </td>
                    <td className="!pr-5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => router.push(openContractHref(c))}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-[#F3F4F6] hover:text-gray-900 dark:text-white/55 dark:hover:bg-white/[0.08] dark:hover:text-white"
                          title="Abrir ficha do contrato"
                          aria-label={`Abrir contrato ${c.id}`}
                        >
                          <IoPencilOutline size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteModal(c)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-white/55 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                          title="Excluir contrato"
                          aria-label={`Excluir contrato ${c.id}`}
                        >
                          <IoTrashOutline size={16} />
                        </button>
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
              Mostrando {formatInt(startItem)}–{formatInt(endItem)} de {formatInt(total)} contratos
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

      {/* Modal de exclusão segura de contrato */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <p className="m-0 text-sm font-semibold text-gray-900 dark:text-white">
              Excluir Contrato #{deleteTarget.id}
            </p>
            <p className="mt-1 text-xs text-gray-500 dark:text-white/55">
              {deleteTarget.client_name || 'Cliente'}
              {deleteTarget.plan_name ? ` — ${deleteTarget.plan_name}` : ''}
            </p>

            {openInvoices === null && (
              <p className="mt-4 flex items-center gap-2 text-xs text-gray-500">
                <IoSyncOutline size={14} className="animate-spin" />
                Verificando faturas em aberto...
              </p>
            )}

            {invoicesError && (
              <p className="mt-4 text-xs font-medium text-rose-600 dark:text-rose-400">
                {invoicesError}
              </p>
            )}

            {hasOpenInvoices && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  Este contrato possui fatura(s) em aberto.
                </p>
                <ul className="mt-2 max-h-44 space-y-1.5 overflow-auto text-xs">
                  {openInvoices?.map((inv) => (
                    <li
                      key={inv.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-black/[0.07] bg-[#F9FAFB] px-3 py-2 dark:border-white/10 dark:bg-white/[0.03]"
                    >
                      <span>
                        Fatura #{inv.id}
                        {inv.due_date ? ` · venc. ${formatDue(inv.due_date)}` : ''}
                        {inv.status ? ` · ${INVOICE_STATUS[inv.status] || inv.status}` : ''}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {fmtCurrency(Number(inv.total || 0))}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] text-gray-500 dark:text-white/50">
                  Quite ou cancele essas faturas antes de excluir o contrato.
                </p>
              </div>
            )}

            {openInvoices !== null && !hasOpenInvoices && !invoicesError && blockedByStatus && (
              <p className="mt-4 text-xs leading-relaxed text-gray-600 dark:text-white/65">
                Cancele o contrato na ficha do cliente antes de excluir. O PPPoE precisa ser encerrado antes de apagar o cadastro.
              </p>
            )}

            {openInvoices !== null && !hasOpenInvoices && !invoicesError && !blockedByStatus && (
              <>
                <p className="mt-4 text-xs leading-relaxed text-gray-600 dark:text-white/65">
                  O contrato será apagado do banco de dados. Esta ação não pode ser desfeita.
                </p>
                <label className="mt-3 block text-xs font-semibold text-gray-700 dark:text-white/80">
                  Motivo da exclusão *
                  <textarea
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                    rows={3}
                    placeholder="Descreva o motivo..."
                    className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-xs text-gray-900 outline-none focus:border-black/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
                  />
                </label>
              </>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="btn-neutral !px-4 !py-2 !text-xs"
              >
                Fechar
              </button>
              {openInvoices !== null && !hasOpenInvoices && !invoicesError && !blockedByStatus && (
                <button
                  type="button"
                  onClick={confirmDelete}
                  disabled={deleting || !deleteReason.trim()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                >
                  {deleting ? 'Excluindo...' : 'Excluir Contrato'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
