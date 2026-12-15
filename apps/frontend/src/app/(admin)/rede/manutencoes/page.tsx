'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Wrench } from 'lucide-react';
import {
  deleteNetworkMaintenance,
  getNetworkMaintenances,
  resolveNetworkMaintenance,
  severityLabel,
  statusLabel,
} from '@/lib/network-maintenances';

function formatWhen(value?: string) {
  if (!value) return '—';
  const [date, time] = value.split(' ');
  if (!date || !time) return value;
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year} ${time.slice(0, 5)}`;
}

function placeText(values?: string[]) {
  if (!values?.length) return '';
  if (values.length <= 2) return values.join(', ');
  return `${values.slice(0, 2).join(', ')} +${values.length - 2}`;
}

function matchesPlace(values: string[] | undefined, term: string) {
  const needle = term.trim().toLocaleLowerCase('pt-BR');
  if (!needle) return true;
  return (values || []).some((value) => value.toLocaleLowerCase('pt-BR').includes(needle));
}

const inputClass =
  'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

export default function ManutencoesPage() {
  const router = useRouter();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [street, setStreet] = useState('');

  const load = () => {
    setLoading(true);
    getNetworkMaintenances()
      .then((response) => setRows(response.data || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const remove = async (id: number) => {
    if (!window.confirm('Arquivar esta manutencao?')) return;
    await deleteNetworkMaintenance(id);
    load();
  };

  const resolve = async (id: number) => {
    if (!window.confirm('Marcar esta manutencao como resolvida? O aviso sai da central do assinante agora.')) return;
    setResolvingId(id);
    try {
      await resolveNetworkMaintenance(id);
      load();
    } catch {
      window.alert('Nao foi possivel resolver a manutencao.');
    } finally {
      setResolvingId(null);
    }
  };

  const visible = rows.filter((row) =>
    matchesPlace(row.cities, city)
    && matchesPlace(row.neighborhoods, neighborhood)
    && matchesPlace(row.streets, street),
  );
  const filtering = Boolean(city.trim() || neighborhood.trim() || street.trim());

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Manutencoes</h1>
        <button
          onClick={() => router.push('/rede/manutencoes/nova')}
          className="flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C]"
        >
          <Plus size={16} />
          Nova manutencao
        </button>
      </div>
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        <input
          value={city}
          onChange={(event) => setCity(event.target.value)}
          placeholder="Filtrar por cidade"
          className={inputClass}
        />
        <input
          value={neighborhood}
          onChange={(event) => setNeighborhood(event.target.value)}
          placeholder="Filtrar por bairro"
          className={inputClass}
        />
        <input
          value={street}
          onChange={(event) => setStreet(event.target.value)}
          placeholder="Filtrar por rua"
          className={inputClass}
        />
      </div>
      <p className="mb-4 text-xs text-gray-500">
        Estes filtros encontram manutencoes ja limitadas a essa cidade, bairro ou rua.
        Para o aviso valer so nesse trecho, marque o endereco no cadastro da manutencao.
      </p>
      {loading ? (
        <div className="h-32 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800" />
      ) : visible.length === 0 ? (
        <div className="py-12 text-center text-gray-500">
          <Wrench size={40} className="mx-auto mb-2 opacity-50" />
          {filtering ? 'Nenhuma manutencao com esse endereco' : 'Nenhuma manutencao cadastrada'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
          <table className="provix-table w-full text-left text-sm">
            <thead>
              <tr>
                <th>Descricao</th>
                <th>Periodo</th>
                <th>Severidade</th>
                <th>Status</th>
                <th>Alcance</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div className="font-medium">{row.description}</div>
                    {!row.is_active && <div className="text-xs text-gray-500">Inativa</div>}
                  </td>
                  <td className="whitespace-nowrap">
                    {formatWhen(row.starts_at)}
                    <div className="text-xs text-gray-500">ate {formatWhen(row.ends_at)}</div>
                  </td>
                  <td>{severityLabel(row.severity)}</td>
                  <td>{statusLabel(row.status)}</td>
                  <td className="text-xs text-gray-500">
                    <div>
                      {row.pop_ids?.length || row.nas_ids?.length || row.olt_ids?.length
                        ? `${row.pop_ids?.length || 0} POP · ${row.nas_ids?.length || 0} NAS · ${row.olt_ids?.length || 0} OLT`
                        : row.cities?.length || row.neighborhoods?.length || row.streets?.length
                          ? 'Por endereco'
                          : 'Rede inteira'}
                    </div>
                    {placeText(row.cities) && <div>Cidade: {placeText(row.cities)}</div>}
                    {placeText(row.neighborhoods) && <div>Bairro: {placeText(row.neighborhoods)}</div>}
                    {placeText(row.streets) && <div>Rua: {placeText(row.streets)}</div>}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <button
                      onClick={() => router.push(`/rede/manutencoes/${row.id}`)}
                      className="mr-3 text-xs text-primary hover:underline"
                    >
                      Editar
                    </button>
                    {Number(row.status) !== 4 && (
                      <button
                        type="button"
                        disabled={resolvingId === Number(row.id)}
                        onClick={() => resolve(Number(row.id))}
                        className="mr-3 text-xs text-emerald-700 hover:underline disabled:opacity-50 dark:text-emerald-400"
                      >
                        {resolvingId === Number(row.id) ? 'Resolvendo...' : 'Resolver'}
                      </button>
                    )}
                    <button onClick={() => remove(row.id)} className="text-xs text-red-600 hover:underline">
                      Arquivar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
