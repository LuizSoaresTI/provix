'use client';

import { FormEvent, Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import api from '@/lib/api';

type PopCard = {
  pop_id: number;
  pop_name: string;
  active: number;
  online: number;
  offline: number;
};

type ReportRow = {
  contract_id: number;
  client_id: number;
  client_name: string;
  login: string;
  mac: string | null;
  wifi_name: string | null;
  pop_id: number;
  pop_name: string;
  online: boolean;
  contact_label: string;
};

type ReportData = {
  configured: boolean;
  message?: string;
  totals: { active: number; online: number; offline: number };
  pops: PopCard[];
  rows: ReportRow[];
};

function Tr069Report() {
  const router = useRouter();
  const params = useSearchParams();
  const status = params.get('status') === 'online' || params.get('status') === 'offline'
    ? params.get('status')
    : '';
  const popId = params.get('pop_id') || '';
  const q = params.get('q') || '';
  const [draft, setDraft] = useState(q);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<ReportData | null>(null);

  useEffect(() => {
    setDraft(q);
  }, [q]);

  useEffect(() => {
    const query = new URLSearchParams();
    if (status) query.set('status', status);
    if (popId) query.set('pop_id', popId);
    if (q) query.set('q', q);
    setLoading(true);
    setError('');
    api.get<ReportData>(`/isp/reports/tecnico/tr069?${query.toString()}`)
      .then((response) => setData(response.data))
      .catch((err) => {
        setData(null);
        setError(err.response?.data?.message || 'Nao foi possivel carregar o relatorio TR-069');
      })
      .finally(() => setLoading(false));
  }, [status, popId, q]);

  const openFilter = (nextStatus: 'online' | 'offline', nextPopId?: number) => {
    const query = new URLSearchParams();
    query.set('status', nextStatus);
    if (nextPopId) query.set('pop_id', String(nextPopId));
    router.push(`/relatorios/tecnico/tr069?${query.toString()}`);
  };

  const search = (event: FormEvent) => {
    event.preventDefault();
    const query = new URLSearchParams();
    if (draft.trim()) query.set('q', draft.trim());
    router.push(query.toString() ? `/relatorios/tecnico/tr069?${query.toString()}` : '/relatorios/tecnico/tr069');
  };

  const selectedPop = data?.pops.find((pop) => String(pop.pop_id) === popId);
  const filterLabel = status === 'online' ? 'Online' : status === 'offline' ? 'Offline' : '';

  return (
    <div>
      <Link href="/relatorios" className="mb-4 inline-block text-sm text-[#DC2626] underline">
        Voltar aos relatorios
      </Link>
      <h1 className="mb-1 text-2xl font-bold">TR-069</h1>
      <p className="mb-6 text-sm provix-label">
        Equipamentos com TR-069 ativo. Online e o ultimo contato nos ultimos 15 minutos.
      </p>

      <form onSubmit={search} className="provix-card mb-4 flex flex-wrap items-end gap-3 p-4">
        <label className="block min-w-[240px] flex-1 text-sm">
          Pesquisar cliente
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Nome completo, login, MAC ou nome do Wi-Fi"
            className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
          />
        </label>
        <button type="submit" className="btn-primary">Pesquisar</button>
        {(status || popId || q) && (
          <Link href="/relatorios/tecnico/tr069" className="btn-neutral">Limpar</Link>
        )}
      </form>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-[#DC2626]" size={28} />
        </div>
      ) : error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="provix-card p-4">
              <div className="text-xs provix-label">Ativo</div>
              <div className="text-2xl font-bold">{data?.totals.active ?? 0}</div>
            </div>
            <button type="button" onClick={() => openFilter('online')} className="provix-card p-4 text-left">
              <div className="text-xs provix-label">Online</div>
              <div className="text-2xl font-bold text-green-600">{data?.totals.online ?? 0}</div>
            </button>
            <button type="button" onClick={() => openFilter('offline')} className="provix-card p-4 text-left">
              <div className="text-xs provix-label">Offline</div>
              <div className="text-2xl font-bold text-red-600">{data?.totals.offline ?? 0}</div>
            </button>
          </div>

          {(data?.pops.length || 0) === 0 ? (
            <p className="mb-4 text-sm provix-label">
              {data?.message || 'Nenhum equipamento com TR-069 ativo.'}
            </p>
          ) : (
            <div className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {data?.pops.map((pop) => (
                <div key={pop.pop_id} className="provix-card p-4">
                  <h2 className="mb-3 text-sm font-semibold">{pop.pop_name}</h2>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div className="text-[11px] provix-label">Ativo</div>
                      <div className="text-xl font-bold">{pop.active}</div>
                    </div>
                    <button type="button" onClick={() => openFilter('online', pop.pop_id)} className="rounded-lg px-1 py-1 hover:bg-black/5 dark:hover:bg-white/5">
                      <div className="text-[11px] provix-label">Online</div>
                      <div className="text-xl font-bold text-green-600">{pop.online}</div>
                    </button>
                    <button type="button" onClick={() => openFilter('offline', pop.pop_id)} className="rounded-lg px-1 py-1 hover:bg-black/5 dark:hover:bg-white/5">
                      <div className="text-[11px] provix-label">Offline</div>
                      <div className="text-xl font-bold text-red-600">{pop.offline}</div>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {(status || q) && (
            <div className="provix-card overflow-x-auto p-4">
              <h2 className="mb-3 text-sm font-semibold">
                {q
                  ? `Pesquisa: ${q}`
                  : `${filterLabel}${selectedPop ? ` · ${selectedPop.pop_name}` : ' · todos os POPs'}`}
              </h2>
              {(data?.rows.length || 0) === 0 ? (
                <p className="text-sm provix-label">Nenhum cliente encontrado.</p>
              ) : (
                <table className="provix-table w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th>Nome completo</th>
                      <th>Login</th>
                      <th>MAC</th>
                      <th>Nome do Wi-Fi</th>
                      <th>POP</th>
                      <th>Tempo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.rows.map((row) => (
                      <tr key={row.contract_id}>
                        <td>
                          <Link href={`/clientes/${row.client_id}`} className="text-[#DC2626] hover:underline">
                            {row.client_name}
                          </Link>
                        </td>
                        <td className="font-mono text-xs">{row.login}</td>
                        <td className="font-mono text-xs">{row.mac || '—'}</td>
                        <td className="break-all">{row.wifi_name || '—'}</td>
                        <td>{row.pop_name}</td>
                        <td className="whitespace-nowrap">{row.contact_label}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function Tr069ReportPage() {
  return (
    <Suspense fallback={<div className="flex justify-center py-12"><Loader2 className="animate-spin text-[#DC2626]" size={28} /></div>}>
      <Tr069Report />
    </Suspense>
  );
}
