'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  applyMigrationToAll,
  getMigrationProviders,
  getMigrationVersions,
  releaseMigrationVersion,
} from '@/lib/migrations-api';

type Version = {
  version: string;
  description: string;
  script_path: string;
  status: 'testing' | 'released';
  tested_at?: string;
  released_at?: string;
  released_by?: string;
  providers_updated: number;
  providers_error: number;
  total_providers: number;
};

type ProviderRow = {
  slug: string;
  company_name: string;
  provider_status: string;
  status: 'success' | 'error' | null;
  applied_at?: string;
  error_msg?: string;
};

type ApplyResult = {
  version: string;
  total: number;
  success: number;
  errors: number;
  results: { slug: string; status: string; error?: string }[];
};

export default function MigrationsPage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const [versions, setVersions] = useState<Version[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Version | null>(null);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [showRelease, setShowRelease] = useState(false);
  const [showApply, setShowApply] = useState(false);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getMigrationVersions();
      setVersions(data || []);
    } catch {
      setVersions([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [authLoading, isSuperAdmin, router]);

  useEffect(() => {
    if (isSuperAdmin) load();
  }, [isSuperAdmin, load]);

  const openDetails = async (v: Version) => {
    setSelected(v);
    setApplyResult(null);
    try {
      const { data } = await getMigrationProviders(v.version);
      setProviders(data || []);
    } catch {
      setProviders([]);
    }
  };

  const pendingCount = (v: Version) =>
    Math.max(0, Number(v.total_providers) - Number(v.providers_updated));

  const handleRelease = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await releaseMigrationVersion(selected.version);
      setShowRelease(false);
      await load();
      await openDetails(selected);
      alert(`Versao ${selected.version} liberada com sucesso`);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao liberar versao');
    }
    setBusy(false);
  };

  const handleApplyAll = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const { data } = await applyMigrationToAll(selected.version);
      setApplyResult(data);
      setShowApply(false);
      await load();
      await openDetails(selected);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao aplicar versao');
    }
    setBusy(false);
  };

  const fmt = (d?: string) => (d ? new Date(d).toLocaleString('pt-BR') : '—');

  const testedProviders = providers.filter((p) => p.status === 'success');

  if (authLoading || !isSuperAdmin) return null;

  return (
    <div>
      <h1 className="text-2xl font-bold mb-2">Versoes do Sistema</h1>
      <p className="text-sm text-gray-500 mb-6">
        Migrations versionadas. Toda versao deve ser testada com sucesso em pelo menos um provedor antes de liberar para producao.
      </p>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-[#DC2626]" />
        </div>
      ) : (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl overflow-x-auto">
          <table className="w-full text-sm min-w-[800px]">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800">
                <th className="text-left p-3 text-gray-500 font-medium">Versao</th>
                <th className="text-left p-3 text-gray-500 font-medium">Descricao</th>
                <th className="text-left p-3 text-gray-500 font-medium">Status</th>
                <th className="text-left p-3 text-gray-500 font-medium">Liberado em</th>
                <th className="text-left p-3 text-gray-500 font-medium">Provedores</th>
                <th className="text-left p-3 text-gray-500 font-medium">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {versions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-gray-500">
                    Nenhuma versao registrada. Execute a migration v001 no servidor.
                  </td>
                </tr>
              ) : (
                versions.map((v) => (
                  <tr key={v.version} className="border-b border-gray-100 dark:border-gray-800 last:border-0">
                    <td className="p-3 font-mono font-medium">{v.version}</td>
                    <td className="p-3">{v.description}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-medium ${
                          v.status === 'released'
                            ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300'
                            : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300'
                        }`}
                      >
                        {v.status === 'released' ? 'Liberado' : 'Em teste'}
                      </span>
                    </td>
                    <td className="p-3 whitespace-nowrap">{fmt(v.released_at)}</td>
                    <td className="p-3">
                      {v.providers_updated}/{v.total_providers}
                      {Number(v.providers_error) > 0 && (
                        <span className="text-red-600 ml-1">({v.providers_error} erro)</span>
                      )}
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => openDetails(v)}
                        className="text-[#DC2626] hover:underline text-sm"
                      >
                        Ver detalhes
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setSelected(null)}>
          <div
            className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-gray-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-gray-200 dark:border-gray-800">
              <h2 className="text-lg font-semibold">
                {selected.version} — {selected.description}
              </h2>
              <p className="text-sm text-gray-500 mt-1">
                Status: {selected.status === 'released' ? 'Liberado' : 'Em teste'} | Script: {selected.script_path}
              </p>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-wrap gap-2">
                {selected.status === 'testing' && (
                  <button
                    type="button"
                    onClick={() => setShowRelease(true)}
                    disabled={busy}
                    className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50"
                  >
                    Liberar versao
                  </button>
                )}
                {selected.status === 'released' && pendingCount(selected) > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowApply(true)}
                    disabled={busy}
                    className="px-4 py-2 border border-[#DC2626] text-[#DC2626] rounded-lg text-sm font-medium disabled:opacity-50"
                  >
                    Aplicar em Todos ({pendingCount(selected)})
                  </button>
                )}
              </div>

              {applyResult && (
                <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 text-sm">
                  <p className="font-medium mb-2">
                    Resultado: {applyResult.success} OK / {applyResult.errors} ERRO
                  </p>
                  <ul className="space-y-1 max-h-40 overflow-y-auto">
                    {applyResult.results.map((r) => (
                      <li key={r.slug}>
                        {r.slug} — {r.status === 'success' ? 'OK' : `ERRO: ${r.error}`}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[600px]">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-800">
                      <th className="text-left p-2 text-gray-500">Provedor</th>
                      <th className="text-left p-2 text-gray-500">Slug</th>
                      <th className="text-left p-2 text-gray-500">Status</th>
                      <th className="text-left p-2 text-gray-500">Aplicado em</th>
                    </tr>
                  </thead>
                  <tbody>
                    {providers.map((p) => (
                      <tr key={p.slug} className="border-b border-gray-100 dark:border-gray-800 last:border-0">
                        <td className="p-2">{p.company_name}</td>
                        <td className="p-2 font-mono text-xs">{p.slug}</td>
                        <td className="p-2">
                          {!p.status && <span className="text-gray-400">Pendente</span>}
                          {p.status === 'success' && <span className="text-green-600">OK</span>}
                          {p.status === 'error' && <span className="text-red-600">Erro</span>}
                        </td>
                        <td className="p-2 whitespace-nowrap">{fmt(p.applied_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-5 border-t border-gray-200 dark:border-gray-800">
              <button type="button" onClick={() => setSelected(null)} className="px-4 py-2 border rounded-lg text-sm">
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {showRelease && selected && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-md w-full border border-gray-200 dark:border-gray-800">
            <h3 className="font-semibold mb-3">Confirmar liberacao da versao {selected.version}?</h3>
            <p className="text-sm text-gray-500 mb-4">
              Esta versao foi testada com sucesso em pelo menos um provedor e esta pronta para ser aplicada em producao.
              Provedores que serao atualizados: {pendingCount(selected)}.
            </p>
            {testedProviders.length > 0 && (
              <div className="text-sm mb-4">
                <p className="font-medium text-gray-700 dark:text-gray-300 mb-1">Testada com sucesso em:</p>
                <ul className="list-disc list-inside text-gray-600 dark:text-gray-400 space-y-0.5">
                  {testedProviders.map((p) => (
                    <li key={p.slug}>
                      {p.company_name} <span className="font-mono text-xs">({p.slug})</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowRelease(false)} className="flex-1 py-2 border rounded-lg text-sm">
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleRelease}
                disabled={busy}
                className="flex-1 py-2 bg-[#DC2626] text-white rounded-lg text-sm disabled:opacity-50"
              >
                Confirmar e Liberar
              </button>
            </div>
          </div>
        </div>
      )}

      {showApply && selected && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-md w-full border border-gray-200 dark:border-gray-800">
            <h3 className="font-semibold mb-3">Aplicar {selected.version} em todos os provedores?</h3>
            <p className="text-sm text-gray-500 mb-4">
              Serao atualizados {pendingCount(selected)} provedores pendentes.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowApply(false)} className="flex-1 py-2 border rounded-lg text-sm">
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleApplyAll}
                disabled={busy}
                className="flex-1 py-2 bg-[#DC2626] text-white rounded-lg text-sm disabled:opacity-50"
              >
                Aplicar em Todos
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
