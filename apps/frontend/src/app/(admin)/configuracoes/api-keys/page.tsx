'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Loader2, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { generateApiKey, getApiKeys, revokeApiKey } from '@/lib/api';

type ApiKeyRow = {
  id: number;
  name: string;
  token_preview: string;
  is_active: number | boolean;
  last_used_at?: string | null;
  created_at: string;
  revoked_at?: string | null;
};

type GeneratedKey = {
  id: number;
  name: string;
  token: string;
  token_preview: string;
  created_at: string;
};

function formatDate(value?: string | null) {
  if (!value) return 'Nunca';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

export default function ApiKeysPage() {
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState<ApiKeyRow | null>(null);
  const [name, setName] = useState('');
  const [generated, setGenerated] = useState<GeneratedKey | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await getApiKeys();
      setKeys(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao carregar chaves de API');
      setKeys([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openGenerateModal = () => {
    setName('');
    setGenerated(null);
    setCopied(false);
    setModalOpen(true);
  };

  const closeGenerateModal = () => {
    setModalOpen(false);
    setName('');
    setGenerated(null);
    setCopied(false);
  };

  const handleGenerate = async () => {
    setSubmitting(true);
    setError('');
    try {
      const { data } = await generateApiKey(name);
      setGenerated(data);
      setName('');
      await load();
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao gerar chave de API');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!generated?.token) return;
    await navigator.clipboard.writeText(generated.token);
    setCopied(true);
  };

  const handleRevoke = async () => {
    if (!confirmRevoke) return;
    setSubmitting(true);
    setError('');
    try {
      await revokeApiKey(confirmRevoke.id);
      setConfirmRevoke(null);
      await load();
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao revogar chave de API');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Chaves de API"
        subtitle="Gerencie os tokens de acesso para integracoes externas com o Provix via API."
        actions={
          <button type="button" onClick={openGenerateModal} className="btn-primary">
            <Plus size={16} />
            Gerar Nova Chave
          </button>
        }
      />

      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}

      <div className="provix-table-wrap">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
          </div>
        ) : keys.length === 0 ? (
          <div className="py-12 text-center">
            <KeyRound className="mx-auto mb-3 h-10 w-10 text-gray-400" />
            <p className="text-sm provix-label">Nenhuma chave de API cadastrada.</p>
          </div>
        ) : (
          <table className="provix-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Preview do token</th>
                <th>Criado em</th>
                <th>Ultimo uso</th>
                <th>Status</th>
                <th>Acoes</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => {
                const active = Boolean(key.is_active) && !key.revoked_at;
                return (
                  <tr key={key.id}>
                    <td className="font-medium">{key.name}</td>
                    <td className="font-mono text-xs">{key.token_preview}</td>
                    <td className="whitespace-nowrap">{formatDate(key.created_at)}</td>
                    <td className="whitespace-nowrap">{formatDate(key.last_used_at)}</td>
                    <td>
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-medium ${
                          active
                            ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                            : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
                        }`}
                      >
                        {active ? 'Ativa' : 'Revogada'}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => setConfirmRevoke(key)}
                        disabled={!active}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2 py-1 text-xs text-red-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-red-900/60 dark:text-red-300"
                      >
                        <Trash2 size={14} />
                        Revogar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-800 dark:bg-[#111111]">
            <div className="mb-4">
              <h2 className="text-lg font-semibold">Gerar Nova Chave</h2>
              <p className="mt-1 text-sm provix-label">
                Use nomes descritivos, como Integracao ChatBot ou Sistema de Cobranca.
              </p>
            </div>

            {!generated ? (
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-medium">Nome da chave</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Integracao ChatBot"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={closeGenerateModal} className="btn-neutral">
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerate}
                    disabled={submitting || !name.trim()}
                    className="btn-primary disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Gerar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-900 dark:border-yellow-900/60 dark:bg-yellow-950/40 dark:text-yellow-200">
                  Este token sera exibido apenas uma vez. Copie e guarde em local seguro.
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Token completo</label>
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={generated.token}
                      className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-xs dark:border-gray-700 dark:bg-gray-900"
                    />
                    <button type="button" onClick={handleCopy} className="btn-neutral">
                      <Copy size={16} />
                      {copied ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button type="button" onClick={closeGenerateModal} className="btn-primary">
                    Fechar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {confirmRevoke && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-800 dark:bg-[#111111]">
            <h2 className="text-lg font-semibold">Revogar chave de API?</h2>
            <p className="mt-2 text-sm provix-label">
              Tem certeza? Esta acao e irreversivel. Integracoes que usam a chave
              "{confirmRevoke.name}" deixarao de acessar a API.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmRevoke(null)} className="btn-neutral">
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleRevoke}
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Revogar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
