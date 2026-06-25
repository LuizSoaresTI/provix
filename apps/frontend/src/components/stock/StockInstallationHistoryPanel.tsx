'use client';

import Link from 'next/link';
import type { StockInstallationEpisode } from '@/lib/stock-api';
import StockInstallGeoLink from '@/components/stock/StockInstallGeoLink';

function fmtDateTime(value?: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('pt-BR');
}

type Props = {
  episodes: StockInstallationEpisode[];
  compact?: boolean;
};

export default function StockInstallationHistoryPanel({
  episodes,
  compact = false,
}: Props) {
  if (!episodes.length) return null;

  return (
    <div className={compact ? 'mb-4' : 'mb-6'}>
      <p className="mb-2 text-sm font-medium text-gray-600 dark:text-gray-300">
        Historico de instalacoes ({episodes.length})
      </p>
      <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
              <th className="p-2 text-left font-medium text-gray-500">Cliente / contrato</th>
              <th className="p-2 text-left font-medium text-gray-500">Instalado em</th>
              <th className="p-2 text-left font-medium text-gray-500">Removido em</th>
              <th className="p-2 text-left font-medium text-gray-500">Localizacao</th>
            </tr>
          </thead>
          <tbody>
            {episodes.map((ep) => (
              <tr
                key={ep.link_id}
                className="border-b border-gray-100 last:border-0 dark:border-gray-800"
              >
                <td className="p-2">
                  <div className="font-medium">{ep.client_name}</div>
                  <div className="text-xs text-gray-500">
                    <Link
                      href={`/clientes/${ep.client_id}/contratos/${ep.contract_id}`}
                      className="text-[#DC2626] hover:underline"
                    >
                      Contrato #{ep.contract_id}
                    </Link>
                    {ep.pppoe_username ? ` — ${ep.pppoe_username}` : ''}
                    {ep.is_active ? (
                      <span className="ml-1 rounded bg-green-500/15 px-1.5 py-0.5 text-green-600 dark:text-green-400">
                        Ativo
                      </span>
                    ) : (
                      <span className="ml-1 rounded bg-gray-500/15 px-1.5 py-0.5 text-gray-500">
                        Encerrado
                      </span>
                    )}
                  </div>
                </td>
                <td className="p-2 text-gray-500">{fmtDateTime(ep.installed_at)}</td>
                <td className="p-2 text-gray-500">{fmtDateTime(ep.removed_at)}</td>
                <td className="p-2">
                  <StockInstallGeoLink
                    latitude={ep.install_latitude}
                    longitude={ep.install_longitude}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
