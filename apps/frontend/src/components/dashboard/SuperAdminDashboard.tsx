'use client';

import { useEffect, useState } from 'react';
import { Building2, CheckCircle, Clock, XCircle } from 'lucide-react';
import api from '@/lib/api';
import { DashboardStats } from '@/types';
import { MetricCard } from '@/components/ui/MetricCard';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function SuperAdminDashboard() {
  const [stats, setStats] = useState<DashboardStats>({ total: 0, active: 0, trial: 0, suspended: 0 });
  const [providers, setProviders] = useState<any[]>([]);

  useEffect(() => {
    api.get('/providers/stats').then((r) => setStats(r.data)).catch(() => {});
    api.get('/providers').then((r) => setProviders(r.data.data?.slice(0, 5) || [])).catch(() => {});
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-6">Dashboard</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <MetricCard title="Total de Provedores" value={stats.total} icon={<Building2 size={18} />} />
        <MetricCard title="Ativos" value={stats.active} icon={<CheckCircle size={18} />} color="green" />
        <MetricCard title="Em Trial" value={stats.trial} icon={<Clock size={18} />} color="amber" />
        <MetricCard title="Suspensos" value={stats.suspended} icon={<XCircle size={18} />} color="red" />
      </div>

      <div className="provix-table-wrap">
        <div className="p-4 border-b border-gray-200 dark:border-gray-800">
          <h3 className="font-semibold text-gray-900 dark:text-gray-100">Provedores Recentes</h3>
        </div>
        <table className="provix-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>Status</th>
              <th>Cadastro</th>
            </tr>
          </thead>
          <tbody>
            {providers.length === 0 ? (
              <tr><td colSpan={3} className="p-4 text-center text-gray-500">Nenhum provedor cadastrado</td></tr>
            ) : (
              providers.map((p: any) => (
                <tr key={p.id}>
                  <td className="font-medium text-gray-900 dark:text-gray-100">{p.company_name}</td>
                  <td><StatusBadge status={p.status} /></td>
                  <td className="text-gray-500">{p.created_at ? new Date(p.created_at).toLocaleDateString('pt-BR') : '-'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
