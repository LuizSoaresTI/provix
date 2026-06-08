'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { getSavedReports } from '@/lib/reports-api';
import { REPORT_MENU } from '@/lib/report-config';

export default function RelatoriosPage() {
  const [saved, setSaved] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getSavedReports()
      .then((r) => setSaved(r.data || []))
      .catch(() => setSaved([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <h1 className="mb-2 text-2xl font-bold">Relatorios</h1>
      <p className="mb-6 text-sm provix-label">
        Gere relatorios com filtro de periodo e exporte em PDF ou Excel.
      </p>

      <div className="mb-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {REPORT_MENU.map((group) => (
          <div key={group.label} className="provix-card">
            <h2 className="mb-3 text-sm font-semibold text-[#F97316]">{group.label}</h2>
            <ul className="space-y-2">
              {group.items.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="text-sm hover:text-[#DC2626] hover:underline">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="provix-card">
        <h2 className="mb-4 text-lg font-semibold">Relatorios Gerados Recentemente</h2>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="animate-spin text-[#DC2626]" size={24} />
          </div>
        ) : saved.length === 0 ? (
          <p className="text-sm provix-label">Nenhum relatorio salvo ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="provix-table w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left">Titulo</th>
                  <th className="text-left">Tipo</th>
                  <th className="text-left">Registros</th>
                  <th className="text-left">Gerado por</th>
                  <th className="text-left">Data</th>
                </tr>
              </thead>
              <tbody>
                {saved.map((r) => (
                  <tr key={r.id}>
                    <td>{r.title}</td>
                    <td className="provix-label">{r.type}</td>
                    <td>{r.total_records}</td>
                    <td>{r.generated_by_name || '—'}</td>
                    <td>{new Date(r.generated_at).toLocaleString('pt-BR')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
