'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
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
    'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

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
    <div className="md:col-span-3 border-t border-gray-200 dark:border-gray-800 pt-4 mt-2">
      <h3 className="text-sm font-semibold text-[#DC2626] mb-3">NFCom — Grupo Fiscal</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">Override Grupo Fiscal NFCom</label>
          <select value={selected} onChange={(e) => setSelected(e.target.value)} className={inp}>
            <option value="">Padrao do Plano</option>
            {grupos.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <button
            type="button"
            onClick={handleSalvar}
            disabled={salvando}
            className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2"
          >
            {salvando && <Loader2 size={14} className="animate-spin" />}
            Salvar grupo fiscal
          </button>
        </div>
      </div>
      {resolvido && (
        <p className="text-xs text-gray-500 mt-2">
          Grupo efetivo na emissao: <strong>{resolvido.nome}</strong>
          {resolvido.origem ? ` (origem: ${resolvido.origem})` : ''}
        </p>
      )}
    </div>
  );
}
