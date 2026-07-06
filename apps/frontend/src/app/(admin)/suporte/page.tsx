'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, Copy, Headphones, Loader2, Search, User } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  applyNocProviderAccessSession,
  saveSuperAdminSessionForNocProviderAccess,
} from '@/lib/noc-provider-support';
import {
  generateNocProviderAccess,
  generateNocSupportAccess,
  NocSupportProviderSearchResult,
  NocSupportSearchResult,
  searchNocSupport,
} from '@/lib/noc-support-api';

const CONTRACT_STATUS: Record<string, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  suspended: 'Suspenso',
  cancelled: 'Cancelado',
};

export default function SuportePage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [providers, setProviders] = useState<NocSupportProviderSearchResult[]>([]);
  const [clients, setClients] = useState<NocSupportSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedClient, setSelectedClient] = useState<NocSupportSearchResult | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<NocSupportProviderSearchResult | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [lastExchangeUrl, setLastExchangeUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [authLoading, isSuperAdmin, router]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setProviders([]);
      setClients([]);
      return;
    }

    const timer = setTimeout(() => {
      setSearching(true);
      setSearchError('');
      searchNocSupport(q)
        .then((res) => {
          setProviders(res.data?.providers || []);
          setClients(res.data?.clients || []);
        })
        .catch((err: any) => {
          setProviders([]);
          setClients([]);
          const status = err.response?.status;
          if (status === 403) {
            setSearchError('Acesso restrito ao Super Admin. Faca login como Super Admin para usar esta tela.');
          } else if (status === 401) {
            setSearchError('Sessao expirada. Faca login novamente.');
          } else {
            setSearchError('Nao foi possivel realizar a busca. Tente novamente.');
          }
        })
        .finally(() => setSearching(false));
    }, 400);

    return () => clearTimeout(timer);
  }, [query]);

  const openClientModal = (item: NocSupportSearchResult) => {
    setSelectedClient(item);
    setSelectedProvider(null);
    setReason('');
    setReasonError('');
    setGenerateError('');
    setLastExchangeUrl('');
    setCopied(false);
  };

  const openProviderModal = (item: NocSupportProviderSearchResult) => {
    setSelectedProvider(item);
    setSelectedClient(null);
    setReason('');
    setReasonError('');
    setGenerateError('');
    setLastExchangeUrl('');
    setCopied(false);
  };

  const closeModal = () => {
    if (generating) return;
    setSelectedClient(null);
    setSelectedProvider(null);
  };

  const handleGenerateClientAccess = async () => {
    if (!selectedClient) return;
    const trimmed = reason.trim();
    if (trimmed.length < 10) {
      setReasonError('Informe o motivo com pelo menos 10 caracteres');
      return;
    }
    setReasonError('');
    setGenerateError('');
    setGenerating(true);
    try {
      const { data } = await generateNocSupportAccess({
        providerSlug: selectedClient.providerSlug,
        clientId: selectedClient.clientId,
        reason: trimmed,
      });
      setLastExchangeUrl(data.exchangeUrl);
      window.open(data.exchangeUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setGenerateError(
        err.response?.data?.message || 'Nao foi possivel gerar o acesso de suporte',
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateProviderAccess = async () => {
    if (!selectedProvider) return;
    const trimmed = reason.trim();
    if (trimmed.length < 10) {
      setReasonError('Informe o motivo com pelo menos 10 caracteres');
      return;
    }
    setReasonError('');
    setGenerateError('');
    setGenerating(true);
    try {
      const { data } = await generateNocProviderAccess({
        providerSlug: selectedProvider.providerSlug,
        reason: trimmed,
      });
      saveSuperAdminSessionForNocProviderAccess();
      applyNocProviderAccessSession(data.access_token, data.user);
      router.push('/dashboard');
      window.location.reload();
    } catch (err: any) {
      setGenerateError(
        err.response?.data?.message || 'Nao foi possivel acessar o painel do provedor',
      );
      setGenerating(false);
    }
  };

  const handleCopy = useCallback(async () => {
    if (!lastExchangeUrl) return;
    try {
      await navigator.clipboard.writeText(lastExchangeUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, [lastExchangeUrl]);

  if (authLoading || !isSuperAdmin) return null;

  const hasResults = providers.length > 0 || clients.length > 0;
  const qLen = query.trim().length;
  const modalOpen = !!selectedClient || !!selectedProvider;

  return (
    <div className="p-6 max-w-3xl">
      <div className="mb-6 flex items-center gap-3">
        <Headphones className="text-[#DC2626]" size={24} />
        <div>
          <h1 className="text-xl font-semibold">Suporte NOC</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Acesse o painel administrativo do provedor ou o portal do cliente com auditoria
          </p>
        </div>
      </div>

      <div className="relative mb-4">
        <Search
          size={18}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Slug do provedor (ex: hi-digital) ou nome/CPF/telefone do cliente"
          className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-10 pr-3 text-sm dark:border-gray-700 dark:bg-[#1a1a1a]"
        />
        {searching && (
          <Loader2
            size={18}
            className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-gray-400"
          />
        )}
      </div>

      {qLen > 0 && qLen < 3 && (
        <p className="text-xs text-gray-500">Digite pelo menos 3 caracteres para buscar.</p>
      )}

      {searchError && (
        <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {searchError}
        </p>
      )}

      {!hasResults && qLen >= 3 && !searching && !searchError && (
        <p className="rounded-lg border border-gray-200 px-4 py-6 text-center text-sm text-gray-500 dark:border-gray-700">
          Nenhum resultado. Use o slug do provedor ou dados do cliente.
        </p>
      )}

      {providers.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Painel administrativo do provedor
          </h2>
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-700">
            {providers.map((provider) => (
              <li key={provider.providerSlug}>
                <button
                  type="button"
                  onClick={() => openProviderModal(provider)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-900/50"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <Building2 size={18} className="mt-0.5 flex-shrink-0 text-[#DC2626]" />
                    <div className="min-w-0">
                      <span className="block font-medium text-sm">{provider.providerName}</span>
                      <span className="text-xs text-gray-500">
                        Painel interno — slug: {provider.providerSlug}
                      </span>
                    </div>
                  </div>
                  <span className="flex-shrink-0 text-xs font-medium text-[#DC2626]">
                    Acessar painel
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {clients.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Portal do cliente — acesso auditado
          </h2>
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-700">
            {clients.map((item) => (
              <li key={`${item.providerSlug}-${item.clientId}`}>
                <button
                  type="button"
                  onClick={() => openClientModal(item)}
                  className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-900/50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <User size={18} className="mt-0.5 flex-shrink-0 text-gray-400" />
                    <div className="min-w-0">
                      <span className="font-medium text-sm">{item.clientName}</span>
                      <span className="mt-0.5 block text-xs text-gray-500">
                        {item.providerName} ({item.providerSlug})
                        {item.cpfCnpj ? ` — ${item.cpfCnpj}` : ''}
                      </span>
                    </div>
                  </div>
                  <span className="mt-1 inline-flex w-fit rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300 sm:mt-0">
                    Contrato: {CONTRACT_STATUS[item.contractStatus] || item.contractStatus}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-lg dark:bg-[#111111]">
            {selectedProvider ? (
              <>
                <h2 className="text-lg font-semibold">Acessar painel administrativo</h2>
                <p className="mt-1 text-sm text-gray-500">
                  {selectedProvider.providerName} — voce entrara no painel interno do provedor
                  (clientes, financeiro, rede), nao no portal do cliente final.
                </p>
              </>
            ) : (
              <>
                <h2 className="text-lg font-semibold">Acesso ao portal do cliente</h2>
                <p className="mt-1 text-sm text-gray-500">
                  {selectedClient?.clientName} — {selectedClient?.providerName}
                </p>
              </>
            )}

            <div className="mt-4">
              <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
                Motivo / numero do chamado (obrigatorio)
              </label>
              <textarea
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError('');
                }}
                rows={3}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-[#1a1a1a]"
                placeholder="Ex: Suporte configuracao gateway - ticket #1234"
              />
              {reasonError && (
                <p className="mt-1 text-xs text-red-600">{reasonError}</p>
              )}
            </div>

            {generateError && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                {generateError}
              </p>
            )}

            {lastExchangeUrl && selectedClient && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
                <p className="text-xs text-amber-900 dark:text-amber-200">
                  Link gerado (valido por 60 segundos). Se o navegador bloqueou o popup, copie e abra
                  manualmente:
                </p>
                <p className="mt-2 break-all text-xs font-mono text-gray-700 dark:text-gray-300">
                  {lastExchangeUrl}
                </p>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#DC2626] hover:underline"
                >
                  <Copy size={14} />
                  {copied ? 'Copiado' : 'Copiar link'}
                </button>
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                disabled={generating}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                {lastExchangeUrl ? 'Fechar' : 'Cancelar'}
              </button>
              {!lastExchangeUrl && (
                <button
                  type="button"
                  onClick={
                    selectedProvider
                      ? handleGenerateProviderAccess
                      : handleGenerateClientAccess
                  }
                  disabled={generating}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {generating && <Loader2 size={16} className="animate-spin" />}
                  {selectedProvider ? 'Entrar no painel' : 'Gerar acesso'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
