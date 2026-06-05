'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Users, FileText, Receipt, HeadphonesIcon, Plus } from 'lucide-react';
import { getIspStats } from '@/lib/isp-api';
import { useAuth } from '@/hooks/useAuth';
import { MetricCard } from '@/components/ui/MetricCard';

const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

export default function ProviderDashboard() {
  const router = useRouter();
  const { user } = useAuth();
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    getIspStats().then((r) => setStats(r.data)).catch(() => {});
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">
        Bem-vindo, {user?.provider?.name || user?.name}
      </h1>
      <p className="text-gray-500 dark:text-gray-400 mb-6">Painel do provedor</p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MetricCard title="Total Clientes" value={stats?.clients?.total || 0} icon={<Users size={18} />} />
        <MetricCard title="Clientes Ativos" value={stats?.clients?.active || 0} icon={<Users size={18} />} color="green" />
        <MetricCard title="Contratos Ativos" value={stats?.contracts?.active || 0} icon={<FileText size={18} />} color="green" />
        <MetricCard title="Tickets Abertos" value={(stats?.tickets?.open || 0) + (stats?.tickets?.inProgress || 0)} icon={<HeadphonesIcon size={18} />} color="amber" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MetricCard title="Faturas Pendentes" value={stats?.invoices?.pending || 0} icon={<Receipt size={18} />} color="amber" trend={{ value: 0, label: fmt(stats?.invoices?.pendingAmount || 0) }} />
        <MetricCard title="Faturas Vencidas" value={stats?.invoices?.overdue || 0} icon={<Receipt size={18} />} color="red" trend={{ value: 0, label: fmt(stats?.invoices?.overdueAmount || 0) }} />
      </div>

      <div className="flex gap-3">
        <button onClick={() => router.push('/clientes/novo')} className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium transition-colors">
          <Plus size={16} /> Novo Cliente
        </button>
        <button onClick={() => router.push('/contratos/novo')} className="flex items-center gap-2 px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
          <Plus size={16} /> Novo Contrato
        </button>
      </div>
    </div>
  );
}
