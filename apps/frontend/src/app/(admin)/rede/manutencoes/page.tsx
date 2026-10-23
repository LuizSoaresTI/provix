'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Wrench } from 'lucide-react';
import {
  deleteNetworkMaintenance,
  getNetworkMaintenances,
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

export default function ManutencoesPage() {
  const router = useRouter();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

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
      {loading ? (
        <div className="h-32 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800" />
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-gray-500">
          <Wrench size={40} className="mx-auto mb-2 opacity-50" />
          Nenhuma manutencao cadastrada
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
              {rows.map((row) => (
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
                    {row.pop_ids?.length || row.nas_ids?.length || row.olt_ids?.length
                      ? `${row.pop_ids?.length || 0} POP · ${row.nas_ids?.length || 0} NAS · ${row.olt_ids?.length || 0} OLT`
                      : 'Rede inteira'}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <button
                      onClick={() => router.push(`/rede/manutencoes/${row.id}`)}
                      className="mr-3 text-xs text-primary hover:underline"
                    >
                      Editar
                    </button>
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
