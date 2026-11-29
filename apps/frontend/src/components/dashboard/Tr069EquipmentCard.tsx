'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Radio } from 'lucide-react';
import api from '@/lib/api';

type Totals = { active: number; online: number; offline: number };

export function Tr069EquipmentCard() {
  const [loading, setLoading] = useState(true);
  const [totals, setTotals] = useState<Totals | null>(null);

  useEffect(() => {
    api.get<{ totals: Totals }>('/isp/reports/tecnico/tr069')
      .then((response) => setTotals(response.data.totals))
      .catch(() => setTotals(null))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="provix-panel">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="provix-panel-title">
          <Radio size={16} className="text-[#F97316]" />
          Equipamento com Tr069
        </div>
        <Link href="/relatorios/tecnico/tr069" className="provix-panel-link">
          Ver relatorio
        </Link>
      </div>
      {loading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="animate-spin text-gray-400" size={24} />
        </div>
      ) : !totals ? (
        <p className="py-4 text-center text-sm provix-label">Nao foi possivel consultar o TR-069</p>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-center">
            <div className="text-xs provix-label">Ativo</div>
            <div className="text-xl font-bold">{totals.active}</div>
          </div>
          <Link
            href="/relatorios/tecnico/tr069?status=online"
            className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-center hover:border-green-600"
          >
            <div className="text-xs provix-label">Online</div>
            <div className="text-xl font-bold text-green-600">{totals.online}</div>
          </Link>
          <Link
            href="/relatorios/tecnico/tr069?status=offline"
            className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-center hover:border-red-600"
          >
            <div className="text-xs provix-label">Offline</div>
            <div className="text-xl font-bold text-red-600">{totals.offline}</div>
          </Link>
        </div>
      )}
    </div>
  );
}
