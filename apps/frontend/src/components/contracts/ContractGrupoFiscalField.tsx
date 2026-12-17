'use client';

import { useEffect, useState } from 'react';
import { IoInformationCircleOutline, IoSyncOutline } from 'react-icons/io5';
import {
  getNfcomGruposFiscais,
  resolverGrupoFiscalContrato,
  vincularGrupoFiscalContrato,
} from '@/lib/api';

type Props = {
  contractId: string;
  nfcomGrupoFiscalId?: number | null;
  onSaved?: () => void;
};

export default function ContractGrupoFiscalField({
  contractId,
  nfcomGrupoFiscalId,
  onSaved,
}: Props) {
  const [grupos, setGrupos] = useState<{ id: number; nome: string }[]>([]);
  const [selected, setSelected] = useState('');
  const [resolvido, setResolvido] = useState<{ nome?: string; origem?: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  const inp =
    'w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs text-gray-900 outline-none transition-colors focus:border-black/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white';

  useEffect(() => {
    getNfcomGruposFiscais()
      .then((r) => setGrupos(Array.isArray(r.data) ? r.data : []))
      .catch(() => setGrupos([]));
  }, []);

  useEffect(() => {
    setSelected(nfcomGrupoFiscalId ? String(nfcomGrupoFiscalId) : '');
  }, [nfcomGrupoFiscalId]);

  useEffect(() => {
    resolverGrupoFiscalContrato(Number(contractId))
      .then((r) => setResolvido(r.data))
      .catch(() => setResolvido(null));
  }, [contractId, nfcomGrupoFiscalId]);

  const handleSalvar = async () => {
    setSalvando(true);
    try {
      const grupoId = selected ? Number(selected) : null;
      await vincularGrupoFiscalContrato(Number(contractId), grupoId);
      alert('Grupo fiscal do contrato atualizado!');
      onSaved?.();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao salvar grupo fiscal');
    }
    setSalvando(false);
  };

  return (
    <div className="flex h-full flex-col rounded-[20px] border border-black/[0.06] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
      <h3 className="text-[14px] font-bold text-gray-900 dark:text-white">
        NFCom - Grupo Fiscal
      </h3>
      <p className="mt-1 text-xs text-gray-500 dark:text-white/50">
        Override Grupo Fiscal NFCom.
      </p>

      <div className="mt-4 space-y-3">
        <div>
          <label className="mb-1.5 block text-[11.5px] font-semibold text-gray-700 dark:text-white/80">
            Padrão do Plano
          </label>
          <select value={selected} onChange={(e) => setSelected(e.target.value)} className={inp}>
            <option value="">Padrão do Plano</option>
            {grupos.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nome}
              </option>
            ))}
          </select>
        </div>

        {resolvido && (
          <div className="flex items-start gap-2 rounded-xl border border-black/[0.06] bg-[#F5F6F8] px-3 py-2.5 text-[11px] leading-relaxed text-gray-600 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white/70">
            <IoInformationCircleOutline size={15} className="mt-0.5 flex-shrink-0 text-gray-400" />
            <span>
              Grupo efetivo na emissão:{' '}
              <strong className="font-semibold text-gray-900 dark:text-white">
                {resolvido.nome}
              </strong>
              {resolvido.origem ? ` (origem: ${resolvido.origem})` : ''}
            </span>
          </div>
        )}
      </div>

      <div className="mt-auto pt-4">
        <button
          type="button"
          onClick={handleSalvar}
          disabled={salvando}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-4 py-2 text-xs font-semibold text-gray-800 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/90 dark:hover:bg-white/[0.08]"
        >
          {salvando && <IoSyncOutline size={13} className="animate-spin" />}
          Salvar grupo fiscal
        </button>
      </div>
    </div>
  );
}
