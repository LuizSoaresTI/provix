'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IoAddOutline,
  IoCreateOutline,
  IoSyncOutline,
  IoTrashOutline,
} from 'react-icons/io5';
import { createNote, deleteNote, getNotes } from '@/lib/client-tabs-api';

type ContractOption = { id: string; plan_name?: string; status?: string };

export default function ClientNotesTab({
  clientId,
  contracts,
}: {
  clientId: string;
  contracts: ContractOption[];
}) {
  const [notes, setNotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [contractId, setContractId] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await getNotes(clientId);
      setNotes(r.data || []);
    } catch {
      setNotes([]);
    }
    setLoading(false);
  }, [clientId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!contractId) {
      alert('Selecione um contrato');
      return;
    }
    if (!note.trim()) {
      alert('Digite a anotação');
      return;
    }

    setSaving(true);
    try {
      await createNote(clientId, { contract_id: contractId, note: note.trim() });
      setShowForm(false);
      setContractId('');
      setNote('');
      await load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao salvar anotação');
    }
    setSaving(false);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Remover esta anotação?')) return;
    try {
      await deleteNote(clientId, id);
      await load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao remover');
    }
  };

  const inp =
    'w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-[13px] text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-black/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/35 dark:focus:border-white/25';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h3 className="text-[15px] font-bold text-gray-900 dark:text-white">Anotações</h3>
          <span className="rounded-full bg-[#F5F6F8] px-2.5 py-0.5 text-xs font-semibold text-gray-600 tabular-nums dark:bg-white/[0.08] dark:text-white/75">
            {notes.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="btn-primary !px-4 !py-2 !text-xs font-semibold"
        >
          <IoAddOutline size={15} />
          Nova Anotação
        </button>
      </div>

      {showForm && (
        <div className="provix-panel !p-6 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-gray-700 dark:text-white/80">
              Contrato *
            </label>
            <select
              value={contractId}
              onChange={(e) => setContractId(e.target.value)}
              className={inp}
            >
              <option value="">Selecionar contrato...</option>
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.id} — {c.plan_name || 'Plano'} ({c.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-gray-700 dark:text-white/80">
              Anotação *
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              placeholder="Escreva observações internas sobre atendimento, negociação ou detalhes técnicos..."
              className={`${inp} resize-none`}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="btn-neutral !px-4 !py-2 !text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn-primary !px-5 !py-2 !text-xs font-semibold disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="provix-panel flex justify-center py-12">
          <IoSyncOutline className="animate-spin text-gray-400" size={22} />
        </div>
      ) : notes.length === 0 ? (
        <div className="provix-panel flex flex-col items-center justify-center py-12 text-center">
          <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F5F6F8] text-gray-400 dark:bg-white/[0.06]">
            <IoCreateOutline size={20} />
          </div>
          <p className="text-sm font-medium text-gray-500 dark:text-white/55">
            Nenhuma anotação registrada
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {notes.map((n) => (
            <div
              key={n.id}
              className="provix-panel !p-5 flex items-start justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] font-medium text-gray-400 dark:text-white/45">
                  <span className="tabular-nums">
                    {new Date(n.created_at).toLocaleString('pt-BR')}
                  </span>
                  {n.plan_name && (
                    <span className="rounded-full bg-[#F5F6F8] px-2 py-0.5 font-semibold text-gray-600 dark:bg-white/[0.07] dark:text-white/75">
                      {n.plan_name}
                    </span>
                  )}
                  {n.created_by_name && <span>· por {n.created_by_name}</span>}
                </div>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-gray-800 dark:text-white/85">
                  {n.note}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(n.id)}
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                title="Excluir anotação"
                aria-label="Excluir anotação"
              >
                <IoTrashOutline size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
