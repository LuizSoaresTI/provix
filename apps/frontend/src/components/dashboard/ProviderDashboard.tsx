'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Users,
  UserCheck,
  FileText,
  DollarSign,
  Clock,
  AlertTriangle,
  AlertCircle,
  XCircle,
  UserPlus,
  FilePlus,
  Calendar,
  Activity,
  Wifi,
  Lock,
  Unlock,
  LogIn,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { DashboardMetricCard } from '@/components/dashboard/DashboardMetricCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import AccessLogActionBadge from '@/components/access-logs/AccessLogActionBadge';
import api from '@/lib/api';
import { getAccessLogsRecent } from '@/lib/isp-api';
import { formatAccessLogDate } from '@/lib/access-logs-utils';
import { PendingCollectionWidget } from '@/components/dashboard/PendingCollectionWidget';
import { NasConnectionsWidget } from '@/components/dashboard/NasConnectionsWidget';
import { ClientsWithoutInvoiceWidget } from '@/components/dashboard/ClientsWithoutInvoiceWidget';
import { Tr069EquipmentCard } from '@/components/dashboard/Tr069EquipmentCard';
import {
  fmtCurrency,
  formatDashboardDate,
  formatRelativeTime,
  getActivityStyle,
  initials,
} from '@/lib/dashboard-utils';

const activityIcons = {
  activity: Activity,
  'user-plus': UserPlus,
  wifi: Wifi,
  dollar: DollarSign,
  'alert-circle': AlertCircle,
  lock: Lock,
  unlock: Unlock,
};

export default function ProviderDashboard() {
  const router = useRouter();
  const { user, loading, isProvider } = useAuth();
  const [metrics, setMetrics] = useState<any>(null);
  const [recentClients, setRecentClients] = useState<any[]>([]);
  const [activity, setActivity] = useState<any[]>([]);
  const [accessLogs, setAccessLogs] = useState<any[]>([]);

  useEffect(() => {
    if (loading || !isProvider) return;

    api.get('/isp/dashboard/metrics').then((r) => setMetrics(r.data)).catch(() => {});
    api.get('/isp/dashboard/recent-clients', { params: { limit: 5 } }).then((r) => setRecentClients(r.data)).catch(() => {});
    api.get('/isp/dashboard/activity', { params: { limit: 5 } }).then((r) => setActivity(r.data)).catch(() => {});
    getAccessLogsRecent(10).then((r) => setAccessLogs(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, [loading, isProvider]);

  const providerName = user?.provider?.name || user?.name || 'Provedor';
  const m = metrics || {};

  return (
    <div>
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>
            Bem-vindo, {providerName}
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-[13px] provix-label">
            <Calendar size={14} />
            {formatDashboardDate()}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => router.push('/clientes/novo')} className="btn-primary">
            <UserPlus size={16} />
            Novo Cliente
          </button>
          <button type="button" onClick={() => router.push('/contratos/novo')} className="btn-neutral">
            <FilePlus size={16} />
            Novo Contrato
          </button>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardMetricCard
          label="Total Clientes"
          value={m.total_clients ?? 0}
          subtext={
            m.new_clients_month > 0
              ? `+${m.new_clients_month} este mes`
              : 'Nenhum novo este mes'
          }
          subtextColor={m.new_clients_month > 0 ? '#16a34a' : undefined}
          barColor="#F97316"
          icon={Users}
          iconBg="#fff5ee"
          iconColor="#F97316"
        />
        <DashboardMetricCard
          label="Clientes Ativos"
          value={m.active_clients ?? 0}
          subtext={`${m.active_clients_pct ?? 0}% dos clientes`}
          barColor="#16a34a"
          icon={UserCheck}
          iconBg="#dcfce7"
          iconColor="#16a34a"
        />
        <DashboardMetricCard
          label="Contratos Ativos"
          value={m.active_contracts ?? 0}
          subtext={
            m.contracts_due_today > 0
              ? `${m.contracts_due_today} vencendo hoje`
              : 'Nenhum vencimento hoje'
          }
          barColor="#2563eb"
          icon={FileText}
          iconBg="#eff6ff"
          iconColor="#2563eb"
        />
        <DashboardMetricCard
          label="Receita do Mes"
          value={fmtCurrency(m.monthly_revenue ?? 0)}
          subtext={
            m.payments_received > 0
              ? `${m.payments_received} pagamentos recebidos`
              : 'Nenhum recebimento'
          }
          barColor="#0891b2"
          icon={DollarSign}
          iconBg="#ecfeff"
          iconColor="#0891b2"
        />
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardMetricCard
          label="Faturas Pendentes"
          value={m.pending_invoices ?? 0}
          subtext={`${fmtCurrency(m.pending_amount ?? 0)} em aberto`}
          subtextColor="#ca8a04"
          barColor="#ca8a04"
          icon={Clock}
          iconBg="#fefce8"
          iconColor="#ca8a04"
        />
        <DashboardMetricCard
          label="Faturas Vencidas"
          value={m.overdue_invoices ?? 0}
          subtext={`${fmtCurrency(m.overdue_amount ?? 0)} em atraso`}
          subtextColor="#DC2626"
          barColor="#DC2626"
          icon={AlertTriangle}
          iconBg="#fef2f2"
          iconColor="#DC2626"
        />
        <DashboardMetricCard
          label="Faturas Canceladas"
          value={m.cancelled_invoices ?? 0}
          subtext={`${fmtCurrency(m.cancelled_amount ?? 0)} cancelados`}
          subtextColor="#6b7280"
          barColor="#6b7280"
          icon={XCircle}
          iconBg="#f3f4f6"
          iconColor="#6b7280"
        />
        <DashboardMetricCard
          label="Ocorrencias Abertas"
          value={m.open_occurrences ?? 0}
          subtext={
            m.occurrences_in_progress > 0
              ? `${m.occurrences_in_progress} em andamento`
              : 'Nenhuma pendente'
          }
          subtextColor="#7c3aed"
          barColor="#7c3aed"
          icon={AlertCircle}
          iconBg="#f5f3ff"
          iconColor="#7c3aed"
        />
      </div>

      <div className="mb-4">
        <ClientsWithoutInvoiceWidget />
      </div>

      <div className="mb-4">
        <Tr069EquipmentCard />
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <NasConnectionsWidget />
        <PendingCollectionWidget />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="provix-panel">
          <div className="mb-4 flex items-center justify-between">
            <div className="provix-panel-title">
              <Users size={16} className="text-[#F97316]" />
              Ultimos Clientes
            </div>
            <Link href="/clientes" className="provix-panel-link">
              Ver todos
            </Link>
          </div>
          {recentClients.length === 0 ? (
            <p className="py-4 text-center text-sm provix-label">Nenhum cliente cadastrado</p>
          ) : (
            recentClients.map((client) => (
              <Link key={client.id} href={`/clientes/${client.id}`} className="provix-list-row hover:opacity-90">
                <div className="provix-avatar-sm">{initials(client.name)}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px]" style={{ color: 'var(--foreground)' }}>
                    {client.name}
                  </div>
                  <div className="truncate text-[11px] provix-label">
                    {client.plan_name || 'Sem contrato'}
                  </div>
                </div>
                <StatusBadge status={client.status} />
              </Link>
            ))
          )}
        </div>

        <div className="provix-panel">
          <div className="provix-panel-title mb-4">
            <Activity size={16} className="text-[#F97316]" />
            Atividade Recente
          </div>
          {activity.length === 0 ? (
            <p className="py-4 text-center text-sm provix-label">Nenhuma atividade registrada</p>
          ) : (
            activity.map((log) => {
              const style = getActivityStyle(log.action || '');
              const Icon = activityIcons[style.icon] || Activity;
              return (
                <div key={log.id} className="provix-list-row">
                  <div className="rounded-lg p-1.5" style={{ background: style.bg }}>
                    <Icon size={14} style={{ color: style.color }} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs" style={{ color: 'var(--foreground)' }}>
                      {log.action}
                    </div>
                    <div className="text-[11px] provix-label">
                      por {log.user_name || 'Sistema'} · {formatRelativeTime(log.minutes_ago ?? 0, log.created_at)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="mt-4">
        <div className="provix-panel">
          <div className="mb-4 flex items-center justify-between">
            <div className="provix-panel-title">
              <LogIn size={16} className="text-[#F97316]" />
              Acessos
            </div>
            <Link href="/configuracoes/logs-acesso" className="provix-panel-link">
              Ver todos
            </Link>
          </div>
          {accessLogs.length === 0 ? (
            <p className="py-4 text-center text-sm provix-label">Nenhum acesso registrado</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="provix-table">
                <thead>
                  <tr>
                    <th>Usuario</th>
                    <th>Acao</th>
                    <th>Data/Hora</th>
                  </tr>
                </thead>
                <tbody>
                  {accessLogs.map((row, index) => (
                    <tr key={`${row.user_name}-${row.created_at}-${index}`}>
                      <td>{row.user_name || '—'}</td>
                      <td>
                        <AccessLogActionBadge action={row.action} />
                      </td>
                      <td className="whitespace-nowrap text-xs provix-label">
                        {formatAccessLogDate(row.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
