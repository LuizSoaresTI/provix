'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { deleteContract, reactivateContract, updateContractStatus } from '@/lib/isp-api';
import { CarneModal } from '@/components/clients/CarneModal';
import { getInternalConfig } from '@/lib/api';

const STATUS_LABELS: Record<string, string> = {
  inactive: 'Inativo',
  active: 'Ativo',
  suspended: 'Suspenso',
  cancelled: 'Cancelado',
};

type ContractRow = {
  id: number | string;
  status: string;
  gateway?: string | null;
  payment_type?: string | null;
  plan_name?: string;
};

type Props = {
  contract: ContractRow;
  clientId: string;
  clientName: string;
  onChanged: () => void;
};

function nextStatuses(status: string): string[] {
  if (status === 'inactive') return ['active', 'cancelled'];
  if (status === 'active') return ['suspended', 'cancelled'];
  if (status === 'suspended') return ['active', 'cancelled'];
  if (status === 'cancelled') return ['inactive'];
  return [];
}

function apiMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { message?: string | string[] } } };
  const message = err.response?.data?.message;
  if (Array.isArray(message)) return message.join(' ');
  return message || fallback;
}

export default function ContractListActions({ contract, clientId, clientName, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [internalOk, setInternalOk] = useState(false);
  const [carneOpen, setCarneOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    getInternalConfig()
      .then((r) => setInternalOk(!!r.data))
      .catch(() => setInternalOk(false));
  }, []);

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

  const handleStatus = async (status: string) => {
    if (!status || status === contract.status || busy) return;
    if (needsCarne(status)) {
      setCarneOpen(true);
      return;
    }
    if (status === 'cancelled' && !confirm('Confirma cancelar este contrato?')) return;
    if (status === 'suspended' && !confirm('Suspender este contrato? O PPPoE passa para o perfil bloqueado.')) return;
    if (status === 'active' && contract.status === 'inactive' && !confirm('Confirma ativar este contrato?')) return;
    if (status === 'inactive' && contract.status === 'cancelled' && !confirm('Reativar este contrato? Ele volta como inativo. O PPPoE so liga quando for ativado.')) {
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
      onChanged();
    } catch (error) {
      alert(apiMessage(error, 'Erro ao alterar o status do contrato'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await deleteContract(contract.id);
      setConfirmDelete(false);
      onChanged();
    } catch (error) {
      alert(apiMessage(error, 'Erro ao excluir o contrato'));
    } finally {
      setBusy(false);
    }
  };

  const options = nextStatuses(contract.status);

  return (
    <>
      <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-300">
        Alterar status
        <select
          value={contract.status}
          disabled={busy}
          onChange={(e) => handleStatus(e.target.value)}
          className="mt-1 w-full min-w-[8.5rem] rounded-md border border-gray-200 bg-white px-2 py-1 text-xs dark:border-gray-700 dark:bg-[#0a0a0a] disabled:opacity-50"
        >
          <option value={contract.status}>{STATUS_LABELS[contract.status] || contract.status}</option>
          {options.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status] || status}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (contract.status === 'active' || contract.status === 'suspended') {
            alert('Cancele o contrato antes de excluir.');
            return;
          }
          setConfirmDelete(true);
        }}
        className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:hover:bg-red-950/40"
      >
        {busy && <Loader2 size={12} className="animate-spin" />}
        Excluir
      </button>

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

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <p className="m-0 font-medium text-gray-900 dark:text-gray-100">Excluir contrato?</p>
            <p className="mt-2 text-sm text-gray-500">
              O contrato <strong>#{contract.id}</strong>
              {contract.plan_name ? ` (${contract.plan_name})` : ''} sai da lista deste cliente.
              O cadastro permanece no banco, apenas oculto.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDelete(false)} className="btn-neutral" disabled={busy}>
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={busy}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busy ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
