'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Search, UserPlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { hasModulePermission } from '@/lib/permissions';
import {
  PRE_REGISTRATION_STATUS_LABEL,
  getPreRegistrations,
  type PreRegistrationListItem,
  type PreRegistrationStatus,
} from '@/lib/pre-registration-api';

function formatWhen(value?: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' });
}

function statusClass(status: PreRegistrationStatus) {
  if (status === 'approved') return 'bg-green-100 text-green-800';
  if (status === 'rejected') return 'bg-red-100 text-red-800';
  return 'bg-orange-100 text-orange-800';
}

export default function PreCadastroPage() {
  const router = useRouter();
  const { user, permissions, loading: authLoading } = useAuth();
  const canView = hasModulePermission(permissions, 'clients', 'view');
  const [rows, setRows] = useState<PreRegistrationListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const slug = user?.provider?.slug || '';

  const publicLink = slug && typeof window !== 'undefined'
    ? `${window.location.origin}/${slug}/pre-cadastro`
    : '';

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page, limit: 15 };
      if (status) params.status = status;
      if (search) params.search = search;
      const { data } = await getPreRegistrations(params);
      setRows(data.data || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 0);
    } catch {
      setRows([]);
    }
    setLoading(false);
  }, [canView, page, search, status]);

  useEffect(() => {
    if (!authLoading && !canView) router.replace('/dashboard');
  }, [authLoading, canView, router]);

  useEffect(() => {
    if (!canView) return;
    load();
  }, [canView, load]);

  useEffect(() => {
    setPage(1);
  }, [search, status]);

  const copyLink = async () => {
    if (!publicLink) return;
    try {
      await navigator.clipboard.writeText(publicLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (authLoading || !canView) return null;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>Pre-cadastro</h1>
          <p className="mt-1 text-sm provix-label">
            Fichas enviadas pelo cliente. Aprovar cria o cadastro. O contrato fica para depois.
          </p>
        </div>
      </div>

      {slug && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: 'var(--border)', background: 'var(--card)' }}>
          <span className="provix-label">Link do cliente:</span>
          <span className="break-all">{publicLink || `/${slug}/pre-cadastro`}</span>
          <button type="button" onClick={copyLink} className="btn-neutral inline-flex items-center gap-1 px-2 py-1 text-xs">
            <Copy size={12} /> {copied ? 'Copiado' : 'Copiar'}
          </button>
        </div>
      )}

      <div className="provix-table-wrap">
        <div className="flex gap-3 p-4">
          <div className="relative max-w-sm flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 provix-label" />
            <input
              type="text"
              placeholder="Nome, CPF, telefone ou e-mail"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              style={{ background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border px-3 py-2 text-sm"
            style={{ background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
          >
            <option value="">Todos</option>
            <option value="pending">Pendente</option>
            <option value="approved">Aprovado</option>
            <option value="rejected">Recusado</option>
          </select>
        </div>
        <table className="provix-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Nome</th>
              <th>CPF/CNPJ</th>
              <th>Contato</th>
              <th>Cidade</th>
              <th>Enviado em</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="p-6 text-center provix-label">Carregando...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center provix-label">
                  <UserPlus size={36} className="mx-auto mb-2 opacity-50" />
                  Nenhum pre-cadastro encontrado
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td className="provix-label">{row.id}</td>
                  <td>
                    <button
                      type="button"
                      onClick={() => router.push(`/pre-cadastro/${row.id}`)}
                      className="font-medium hover:underline"
                      style={{ color: 'var(--foreground)' }}
                    >
                      {row.name}
                    </button>
                  </td>
                  <td className="provix-label">{row.cpf_cnpj || '-'}</td>
                  <td className="provix-label">{row.whatsapp || row.phone || row.email || '-'}</td>
                  <td className="provix-label">{[row.address_city, row.address_state].filter(Boolean).join(' / ') || '-'}</td>
                  <td className="provix-label whitespace-nowrap">{formatWhen(row.created_at)}</td>
                  <td>
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${statusClass(row.status)}`}>
                      {PRE_REGISTRATION_STATUS_LABEL[row.status] || row.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm provix-label">{total} pre-cadastro(s)</span>
          <div className="flex gap-1">
            {Array.from({ length: totalPages }, (_, index) => (
              <button
                key={index}
                type="button"
                onClick={() => setPage(index + 1)}
                className={`rounded px-3 py-1 text-sm ${page === index + 1 ? 'btn-primary' : 'btn-neutral'}`}
              >
                {index + 1}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
