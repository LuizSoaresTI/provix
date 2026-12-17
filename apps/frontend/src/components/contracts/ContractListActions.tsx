'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  deleteContract,
  getContractOpenInvoices,
  reactivateContract,
  updateContractStatus,
} from '@/lib/isp-api';
import { CarneModal } from '@/components/clients/CarneModal';
import { getInternalConfig } from '@/lib/api';

const STATUS_OPTIONS = [
  { value: 'inactive', label: 'Inativo' },
  { value: 'active', label: 'Ativo' },
  { value: 'cancelled', label: 'Cancelado' },
  { value: 'suspended', label: 'Suspenso' },
] as const;

const INVOICE_STATUS: Record<string, string> = {
  pending: 'Pendente',
  overdue: 'Vencida',
  open: 'Aberta',
};

type ContractRow = {
  id: number | string;
  status: string;
  gateway?: string | null;
  payment_type?: string | null;
  plan_name?: string;
};

type OpenInvoice = {
  id: number;
  reference_month?: string | null;
  due_date?: string | null;
  total: number;
  status: string;
};

type Props = {
  contract: ContractRow;
  clientId: string;
  clientName: string;
  onChanged: () => void;
};

function apiMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { message?: string | string[] } } };
  const message = err.response?.data?.message;
  if (Array.isArray(message)) return message.join(' ');
  return message || fallback;
}

function formatDue(value: unknown): string {
  if (!value) return '-';
  const raw = String(value).slice(0, 10);
  const [year, month, day] = raw.split('-');
  if (!year || !month || !day) return raw;
  return `${day}/${month}/${year}`;
}

function formatMoney(value: number): string {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default function ContractListActions({ contract, clientId, clientName, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [internalOk, setInternalOk] = useState(false);
  const [carneOpen, setCarneOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState(contract.status);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [invoices, setInvoices] = useState<OpenInvoice[] | null>(null);
  const [invoicesError, setInvoicesError] = useState('');

  useEffect(() => {
    getInternalConfig()
      .then((r) => setInternalOk(!!r.data))
      .catch(() => setInternalOk(false));
  }, []);

  useEffect(() => {
    setSelectedStatus(contract.status);
  }, [contract.status]);

  const showMikrotikResult = (data: { mikrotikWarning?: string; mikrotik_sync_error?: string }) => {
    const warn = data?.mikrotikWarning || data?.mikrotik_sync_error;
    if (warn) {
      alert(`Atencao Mikrotik: ${warn}\n\nO status do contrato foi alterado no Provix.`);
    }
  };

  const needsCarne = (status: string) =>
    status === 'active' &&
    contract.status === 'inactive' &&
    internalOk &&
    (contract.gateway === 'internal' || contract.payment_type === 'carne');

  const applyStatus = async () => {
    const status = selectedStatus;
    if (!status || status === contract.status || busy) {
      setStatusOpen(false);
      return;
    }
    if (needsCarne(status)) {
      setStatusOpen(false);
      setCarneOpen(true);
      return;
    }

    setBusy(true);
    try {
      if (status === 'inactive' && contract.status === 'cancelled') {
        await reactivateContract(contract.id);
      } else {
        const response = await updateContractStatus(String(contract.id), status);
        if (status === 'active' || status === 'suspended' || status === 'cancelled') {
          showMikrotikResult(response.data);
        }
      }
      setStatusOpen(false);
      onChanged();
    } catch (error) {
      alert(apiMessage(error, 'Erro ao alterar o status do contrato'));
    } finally {
      setBusy(false);
    }
  };

  const openDelete = () => {
    setReason('');
    setInvoices(null);
    setInvoicesError('');
    setDeleteOpen(true);
    getContractOpenInvoices(contract.id)
      .then((r) => setInvoices(Array.isArray(r.data) ? r.data : []))
      .catch((error) => {
        setInvoices([]);
        setInvoicesError(apiMessage(error, 'Nao foi possivel verificar as faturas'));
      });
  };

  const blockedByStatus = contract.status === 'active' || contract.status === 'suspended';
  const hasOpenInvoices = (invoices?.length || 0) > 0;

  const confirmDelete = async () => {
    if (!reason.trim() || hasOpenInvoices || blockedByStatus || busy) return;
    setBusy(true);
    try {
      await deleteContract(contract.id, reason.trim());
      setDeleteOpen(false);
      onChanged();
    } catch (error) {
      alert(apiMessage(error, 'Erro ao excluir o contrato'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setSelectedStatus(contract.status);
            setStatusOpen(true);
          }}
          className="rounded-full bg-[#111215] px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
        >
          Alterar Status
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={openDelete}
          className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-[11px] font-semibold text-rose-600 transition-colors hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
        >
          Excluir
        </button>
      </div>

      {statusOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <p className="m-0 font-medium text-gray-900 dark:text-gray-100">Alterar Status</p>
            <p className="mt-1 text-sm text-gray-500">
              Contrato #{contract.id}
              {contract.plan_name ? ` — ${contract.plan_name}` : ''}
            </p>
            <div className="mt-4 space-y-2">
              {STATUS_OPTIONS.map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={`contract-status-${contract.id}`}
                    value={option.value}
                    checked={selectedStatus === option.value}
                    onChange={() => setSelectedStatus(option.value)}
                  />
                  {option.label}
                </label>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setStatusOpen(false)} className="btn-neutral" disabled={busy}>
                Cancelar
              </button>
              <button
                type="button"
                onClick={applyStatus}
                disabled={busy}
                className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
              >
                {busy ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <p className="m-0 font-medium text-gray-900 dark:text-gray-100">Excluir Contrato</p>
            <p className="mt-1 text-sm text-gray-500">
              Contrato #{contract.id}
              {contract.plan_name ? ` — ${contract.plan_name}` : ''}
            </p>

            {invoices === null && (
              <p className="mt-4 flex items-center gap-2 text-sm text-gray-500">
                <Loader2 size={14} className="animate-spin" />
                Verificando faturas...
              </p>
            )}

            {invoicesError && <p className="mt-4 text-sm text-red-600">{invoicesError}</p>}

            {hasOpenInvoices && (
              <div className="mt-4">
                <p className="text-sm font-medium text-red-600">Este contrato tem fatura em aberto.</p>
                <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-sm">
                  {invoices?.map((invoice) => (
                    <li key={invoice.id} className="flex items-center justify-between gap-3 rounded-md border border-gray-200 px-2 py-1 dark:border-gray-700">
                      <span>
                        Fatura #{invoice.id}
                        {invoice.due_date ? ` — venc. ${formatDue(invoice.due_date)}` : ''}
                        {invoice.status ? ` — ${INVOICE_STATUS[invoice.status] || invoice.status}` : ''}
                      </span>
                      <span className="font-medium">{formatMoney(invoice.total)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-gray-500">Quite ou cancele essas faturas antes de excluir o contrato.</p>
              </div>
            )}

            {invoices !== null && !hasOpenInvoices && !invoicesError && blockedByStatus && (
              <p className="mt-4 text-sm text-gray-600 dark:text-gray-300">
                Cancele o contrato antes de excluir. O PPPoE precisa ser encerrado antes de apagar o cadastro.
              </p>
            )}

            {invoices !== null && !hasOpenInvoices && !invoicesError && !blockedByStatus && (
              <>
                <p className="mt-4 text-sm text-gray-600 dark:text-gray-300">
                  O contrato sera apagado do banco de dados. Esta acao nao pode ser desfeita.
                </p>
                <label className="mt-3 block text-sm font-medium">
                  Motivo da exclusao *
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={3}
                    className="mt-1 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-[#0a0a0a]"
                  />
                </label>
              </>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteOpen(false)} className="btn-neutral" disabled={busy}>
                Fechar
              </button>
              {invoices !== null && !hasOpenInvoices && !invoicesError && !blockedByStatus && (
                <button
                  type="button"
                  onClick={confirmDelete}
                  disabled={busy || !reason.trim()}
                  className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {busy ? 'Excluindo...' : 'Excluir Contrato'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {carneOpen && (
        <CarneModal
          open={carneOpen}
          onClose={() => setCarneOpen(false)}
          contractId={contract.id}
          clientId={clientId}
          clientName={clientName}
          planName={contract.plan_name}
          mode="activate"
          onSuccess={() => {
            setCarneOpen(false);
            onChanged();
          }}
        />
      )}
    </>
  );
}
