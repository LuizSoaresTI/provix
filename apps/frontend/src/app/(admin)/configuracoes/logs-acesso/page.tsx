'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import AccessLogActionBadge from '@/components/access-logs/AccessLogActionBadge';
import { getAccessLogs } from '@/lib/isp-api';
import { formatAccessLogDate } from '@/lib/access-logs-utils';

type AccessLogRow = {
  id: number;
  user_name: string;
  action: string;
  ip?: string | null;
  device?: string | null;
  os?: string | null;
  browser?: string | null;
  created_at: string;
};

export default function LogsAcessoPage() {
  const [logs, setLogs] = useState<AccessLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await getAccessLogs(100);
      setLogs(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao carregar logs de acesso');
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Logs de Acesso"
        subtitle="Registro de acessos ao sistema"
      />

      {error && (
        <p className="mb-4 text-sm text-red-500">{error}</p>
      )}

      <div className="provix-table-wrap">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
          </div>
        ) : logs.length === 0 ? (
          <p className="py-12 text-center text-sm provix-label">
            Nenhum registro de acesso encontrado.
          </p>
        ) : (
          <table className="provix-table">
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Data/Hora</th>
                <th>Acao</th>
                <th>IP</th>
                <th>Dispositivo</th>
                <th>SO</th>
                <th>Navegador</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((row) => (
                <tr key={row.id}>
                  <td>{row.user_name || '—'}</td>
                  <td className="whitespace-nowrap">{formatAccessLogDate(row.created_at)}</td>
                  <td>
                    <AccessLogActionBadge action={row.action} />
                  </td>
                  <td className="font-mono text-xs">{row.ip || '—'}</td>
                  <td>{row.device || '—'}</td>
                  <td>{row.os || '—'}</td>
                  <td>{row.browser || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
