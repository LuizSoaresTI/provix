'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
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
      alert('Digite a anotacao');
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
      alert(e.response?.data?.message || 'Erro ao salvar anotacao');
    }
    setSaving(false);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Remover esta anotacao?')) return;
    try {
      await deleteNote(clientId, id);
      await load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao remover');
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-semibold">Anotacoes</h3>
        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 px-3 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium"
        >
          <Plus size={14} />
          Nova Anotacao
        </button>
      </div>

      {showForm && (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5 mb-6 space-y-4">
          <div>
            <label className="block text-sm text-gray-500 mb-1">Contrato</label>
            <select
              value={contractId}
              onChange={(e) => setContractId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-transparent text-sm"
            >
              <option value="">Selecionar contrato...</option>
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.plan_name || 'Plano'} — {c.status}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Anotacao</label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-transparent text-sm resize-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-gray-400" size={24} />
        </div>
      ) : notes.length === 0 ? (
        <p className="text-gray-500 text-center py-8">Nenhuma anotacao</p>
      ) : (
        <div className="space-y-3">
          {notes.map((n) => (
            <div
              key={n.id}
              className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-4 flex justify-between gap-4"
            >
              <div>
                <p className="text-xs text-gray-500 mb-2">
                  {new Date(n.created_at).toLocaleString('pt-BR')}
                  {n.plan_name ? ` — ${n.plan_name}` : ''}
                  {n.created_by_name ? ` — ${n.created_by_name}` : ''}
                </p>
                <p className="text-sm whitespace-pre-wrap">{n.note}</p>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(n.id)}
                className="shrink-0 flex items-center gap-1 px-2 py-1 text-xs border border-red-200 text-red-600 rounded hover:bg-red-50 dark:hover:bg-red-950/30 h-fit"
              >
                <Trash2 size={12} />
                Excluir
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
