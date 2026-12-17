'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IoAddOutline,
  IoDocumentOutline,
  IoOpenOutline,
  IoSyncOutline,
  IoTrashOutline,
} from 'react-icons/io5';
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

  const inp =
    'w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-[13px] text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-black/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/35 dark:focus:border-white/25';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h3 className="text-[15px] font-bold text-gray-900 dark:text-white">Documentos</h3>
          <span className="rounded-full bg-[#F5F6F8] px-2.5 py-0.5 text-xs font-semibold text-gray-600 tabular-nums dark:bg-white/[0.08] dark:text-white/75">
            {documents.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="btn-primary !px-4 !py-2 !text-xs font-semibold"
        >
          <IoAddOutline size={15} />
          Novo Documento
        </button>
      </div>

      {showForm && (
        <div className="provix-panel !p-6 space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-700 dark:text-white/80">
                Contrato (opcional)
              </label>
              <select
                value={contractId}
                onChange={(e) => setContractId(e.target.value)}
                className={inp}
              >
                <option value="">Sem vínculo de contrato</option>
                {contracts.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.id} — {c.plan_name || 'Plano'} ({c.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-700 dark:text-white/80">
                Arquivo (.pdf, .jpg, .png, .webp) *
              </label>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
                className={`${inp} !py-2 file:mr-3 file:rounded-full file:border-0 file:bg-[#111215] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white dark:file:bg-white dark:file:text-[#111215]`}
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-gray-700 dark:text-white/80">
              Descrição
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Ex.: Comprovante de residência, RG frente e verso..."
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
      ) : (
        <div className="provix-table-wrap">
          <div className="overflow-x-auto">
            <table className="provix-table">
              <thead>
                <tr>
                  <th className="!pl-5">Arquivo</th>
                  <th>Contrato</th>
                  <th>Descrição</th>
                  <th>Data / Hora</th>
                  <th className="!pr-5 !text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {documents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center">
                      <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F5F6F8] text-gray-400 dark:bg-white/[0.06]">
                        <IoDocumentOutline size={20} />
                      </div>
                      <p className="text-sm font-medium text-gray-500 dark:text-white/55">
                        Nenhum documento cadastrado
                      </p>
                    </td>
                  </tr>
                ) : (
                  documents.map((doc) => (
                    <tr key={doc.id}>
                      <td className="!pl-5">
                        <div className="flex items-center gap-2.5">
                          {isImage(doc.filetype) ? (
                            <img
                              src={getUploadUrl(doc.fileurl)}
                              alt=""
                              className="h-8 w-8 rounded-lg border border-black/10 object-cover dark:border-white/10"
                            />
                          ) : (
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F5F6F8] text-gray-500 dark:bg-white/[0.07]">
                              <IoDocumentOutline size={15} />
                            </span>
                          )}
                          <span className="max-w-[220px] truncate text-xs font-semibold text-gray-900 dark:text-white">
                            {doc.filename}
                          </span>
                        </div>
                      </td>
                      <td className="text-xs text-gray-600 dark:text-white/70">
                        {contractLabel(doc)}
                      </td>
                      <td className="max-w-[240px] truncate text-xs text-gray-500 dark:text-white/55">
                        {doc.description || '—'}
                      </td>
                      <td className="whitespace-nowrap text-xs text-gray-500 tabular-nums dark:text-white/55">
                        {new Date(doc.created_at).toLocaleString('pt-BR')}
                      </td>
                      <td className="!pr-5">
                        <div className="flex items-center justify-end gap-1.5">
                          <a
                            href={getUploadUrl(doc.fileurl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-neutral !px-3 !py-1.5 !text-xs font-medium"
                          >
                            <IoOpenOutline size={13} />
                            Abrir
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDelete(doc.id)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                            title="Excluir documento"
                            aria-label="Excluir documento"
                          >
                            <IoTrashOutline size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
