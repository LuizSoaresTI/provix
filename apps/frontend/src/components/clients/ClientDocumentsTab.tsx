'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Plus, Trash2 } from 'lucide-react';
import {
  deleteDocument,
  getDocuments,
  getUploadUrl,
  uploadDocument,
} from '@/lib/client-tabs-api';

type ContractOption = { id: string; plan_name?: string; status?: string };

export default function ClientDocumentsTab({
  clientId,
  contracts,
}: {
  clientId: string;
  contracts: ContractOption[];
}) {
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [contractId, setContractId] = useState('');
  const [description, setDescription] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await getDocuments(clientId);
      setDocuments(r.data || []);
    } catch {
      setDocuments([]);
    }
    setLoading(false);
  }, [clientId]);

  useEffect(() => {
    load();
  }, [load]);

  const contractLabel = (doc: any) => {
    if (!doc.contract_id) return '—';
    return doc.plan_name ? `${doc.plan_name}` : 'Contrato';
  };

  const isImage = (filetype: string) => filetype?.startsWith('image/');

  const handleSave = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      alert('Selecione um arquivo');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert('Arquivo excede 10MB');
      return;
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (contractId) fd.append('contract_id', contractId);
      if (description.trim()) fd.append('description', description.trim());
      await uploadDocument(clientId, fd);
      setShowForm(false);
      setContractId('');
      setDescription('');
      if (fileRef.current) fileRef.current.value = '';
      await load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao salvar documento');
    }
    setSaving(false);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Remover este documento?')) return;
    try {
      await deleteDocument(clientId, id);
      await load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao remover');
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-semibold">Documentos</h3>
        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 px-3 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium"
        >
          <Plus size={14} />
          Novo Documento
        </button>
      </div>

      {showForm && (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5 mb-6 space-y-4">
          <div>
            <label className="block text-sm text-gray-500 mb-1">Contrato (opcional)</label>
            <select
              value={contractId}
              onChange={(e) => setContractId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-transparent text-sm"
            >
              <option value="">Sem vinculo de contrato</option>
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.plan_name || 'Plano'} — {c.status}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Arquivo (.pdf, .jpg, .png, .webp)</label>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
              className="w-full text-sm"
            />
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Descricao</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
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
      ) : (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800">
                <th className="text-left p-3 text-gray-500 font-medium">Nome</th>
                <th className="text-left p-3 text-gray-500 font-medium">Contrato</th>
                <th className="text-left p-3 text-gray-500 font-medium">Descricao</th>
                <th className="text-left p-3 text-gray-500 font-medium">Data/Hora</th>
                <th className="text-right p-3 text-gray-500 font-medium">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {documents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-gray-500">
                    Nenhum documento cadastrado
                  </td>
                </tr>
              ) : (
                documents.map((doc) => (
                  <tr
                    key={doc.id}
                    className="border-b border-gray-100 dark:border-gray-800 last:border-0"
                  >
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        {isImage(doc.filetype) && (
                          <img
                            src={getUploadUrl(doc.fileurl)}
                            alt=""
                            className="w-8 h-8 object-cover rounded border border-gray-200 dark:border-gray-700"
                          />
                        )}
                        <span className="font-medium truncate max-w-[180px]">{doc.filename}</span>
                      </div>
                    </td>
                    <td className="p-3">{contractLabel(doc)}</td>
                    <td className="p-3 text-gray-500 max-w-[200px] truncate">
                      {doc.description || '—'}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      {new Date(doc.created_at).toLocaleString('pt-BR')}
                    </td>
                    <td className="p-3">
                      <div className="flex justify-end gap-2">
                        <a
                          href={getUploadUrl(doc.fileurl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 px-2 py-1 text-xs border border-gray-200 dark:border-gray-700 rounded hover:bg-gray-50 dark:hover:bg-gray-800"
                        >
                          <ExternalLink size={12} />
                          Abrir
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDelete(doc.id)}
                          className="flex items-center gap-1 px-2 py-1 text-xs border border-red-200 text-red-600 rounded hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 size={12} />
                          Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
