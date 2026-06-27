'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Wifi } from 'lucide-react';
import { getDashboardNasConnections } from '@/lib/isp-api';

type NasRow = {
  nas_id: number;
  nas_name: string;
  total_active: number;
  online: number;
  offline: number;
};

type NasConnectionsData = {
  nas: NasRow[];
  totals: { total_active: number; online: number; offline: number };
};

export function NasConnectionsWidget() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<NasConnectionsData | null>(null);

  useEffect(() => {
    getDashboardNasConnections()
      .then((r) => setData(r.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  const totals = data?.totals ?? { total_active: 0, online: 0, offline: 0 };
  const rows = data?.nas ?? [];
  const hasClients = totals.total_active > 0;

  return (
    <div className="provix-panel h-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="provix-panel-title">
          <Wifi size={16} className="text-[#F97316]" />
          Clientes por NAS
        </div>
        <Link href="/relatorios/tecnico/clientes-conectados" className="provix-panel-link">
          Ver conectados
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin text-gray-400" size={24} />
        </div>
      ) : rows.length === 0 ? (
        <p className="py-4 text-center text-sm provix-label">Nenhum NAS ativo cadastrado</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-3">
            <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-center">
              <div className="text-xs provix-label">Online</div>
              <div className="text-xl font-bold text-green-600">{totals.online}</div>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-center">
              <div className="text-xs provix-label">Offline</div>
              <div className="text-xl font-bold text-red-600">{totals.offline}</div>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-center">
              <div className="text-xs provix-label">Ativos</div>
              <div className="text-xl font-bold" style={{ color: 'var(--foreground)' }}>
                {totals.total_active}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {rows.map((row) => (
              <div
                key={row.nas_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
              >
                <span className="font-medium truncate" style={{ color: 'var(--foreground)' }}>
                  {row.nas_name}
                </span>
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-green-600">
                    {row.online} online
                  </span>
                  <span className="text-red-600">
                    {row.offline} offline
                  </span>
                  {!hasClients && row.total_active === 0 && (
                    <span className="provix-label">sem contratos</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <p className="mt-3 text-xs provix-label">
            Baseado em sessoes PPPoE registradas no sistema. Online: sessao aberta no banco.
          </p>
        </>
      )}
    </div>
  );
}
