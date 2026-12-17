'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  IoAddOutline,
  IoArrowForwardOutline,
  IoCheckmarkOutline,
  IoPeopleOutline,
  IoStatsChartOutline,
} from 'react-icons/io5';
import { useAuth } from '@/hooks/useAuth';
import { StatusBadge } from '@/components/ui/StatusBadge';
import api from '@/lib/api';
import { PendingCollectionWidget } from '@/components/dashboard/PendingCollectionWidget';
import { NasConnectionsWidget } from '@/components/dashboard/NasConnectionsWidget';
import { ClientsWithoutInvoiceWidget } from '@/components/dashboard/ClientsWithoutInvoiceWidget';
import { Tr069EquipmentCard } from '@/components/dashboard/Tr069EquipmentCard';
import { DashboardInsights } from './DashboardInsights';
import { MonthlyRevenueChart } from '@/components/dashboard/MonthlyRevenueChart';
import {
  fmtCurrency,
  formatRelativeTime,
  initials,
} from '@/lib/dashboard-utils';

function formatInt(value: number) {
  return new Intl.NumberFormat('pt-BR').format(value);
}

function getActivityDotColor(action: string) {
  const text = action.toLowerCase();
  if (/remov|cancel|exclu|suspens|bloque/.test(text)) return '#EF4444';
  if (/juros|manual|alter|edit/.test(text)) return '#F59E0B';
  if (/pag|baixa|receb|reativ|cadastr/.test(text)) return '#10B981';
  if (/os #|ocorrenc/.test(text)) return '#8B5CF6';
  return '#6B7280';
}

export default function ProviderDashboard() {
  const router = useRouter();
  const { loading, isProvider, permissions } = useAuth();
  const [metrics, setMetrics] = useState<any>(null);
  const [recentClients, setRecentClients] = useState<any[]>([]);
  const [activity, setActivity] = useState<any[]>([]);

  useEffect(() => {
    if (loading || !isProvider) return;

    api.get('/isp/dashboard/metrics').then((r) => setMetrics(r.data)).catch(() => {});
    api.get('/isp/dashboard/recent-clients', { params: { limit: 5 } }).then((r) => setRecentClients(r.data)).catch(() => {});
    api.get('/isp/dashboard/activity', { params: { limit: 5 } }).then((r) => setActivity(r.data)).catch(() => {});
  }, [loading, isProvider]);

  const m = metrics || {};

  const totalClients = Number(m.total_clients ?? 0);
  const activeClients = Number(m.active_clients ?? 0);
  const activePct = Math.max(0, Math.min(100, Number(m.active_clients_pct ?? 0)));
  const newClientsMonth = Number(m.new_clients_month ?? 0);
  const activeContracts = Number(m.active_contracts ?? 0);
  const contractsDueToday = Number(m.contracts_due_today ?? 0);

  const monthlyRevenue = Number(m.monthly_revenue ?? 0);
  const paymentsReceived = Number(m.payments_received ?? 0);
  const avgTicket = paymentsReceived > 0 ? monthlyRevenue / paymentsReceived : 0;

  const pendingInvoices = Number(m.pending_invoices ?? 0);
  const pendingAmount = Number(m.pending_amount ?? 0);
  const overdueInvoices = Number(m.overdue_invoices ?? 0);
  const overdueAmount = Number(m.overdue_amount ?? 0);
  const cancelledInvoices = Number(m.cancelled_invoices ?? 0);
  const cancelledAmount = Number(m.cancelled_amount ?? 0);

  const openOccurrences = Number(m.open_occurrences ?? 0);
  const occurrencesInProgress = Number(m.occurrences_in_progress ?? 0);

  // Proporções da barra financeira
  const totalInvoicesCount = pendingInvoices + overdueInvoices + cancelledInvoices;
  const baseCount = Math.max(totalInvoicesCount, 1);
  // Reserva 15% visual de capacidade restante quando houver faturas para manter estética da barra
  const filledScale = totalInvoicesCount > 0 ? 0.85 : 0;
  const pendingBarPct = (pendingInvoices / baseCount) * 100 * filledScale;
  const overdueBarPct = (overdueInvoices / baseCount) * 100 * filledScale;
  const cancelledBarPct = (cancelledInvoices / baseCount) * 100 * filledScale;

  // Medidor radial SVG (deixa leve gap no topo a 100% como na referência editorial)
  const radialRadius = 50;
  const radialCircumference = 2 * Math.PI * radialRadius;
  const maxArc = radialCircumference * 0.94;
  const radialStrokeOffset = radialCircumference - (activePct / 100) * maxArc;

  return (
    <div className="space-y-5">
      {/* Ações rápidas responsivas para telas < xl (em xl+ já ficam na TopBar) */}
      <div className="flex flex-wrap items-center gap-2 xl:hidden">
        <button
          type="button"
          onClick={() => router.push('/clientes/novo')}
          className="btn-primary !px-3.5 !py-2 !text-xs font-semibold"
        >
          <IoAddOutline size={15} />
          Novo Cliente
        </button>
        <button
          type="button"
          onClick={() => router.push('/contratos/novo')}
          className="btn-neutral !px-3.5 !py-2 !text-xs font-semibold"
        >
          <IoAddOutline size={15} />
          Novo Contrato
        </button>
      </div>

      {/* Linha 1: Hero Card Preto Fosco (Receita) + Clientes & Contratos */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Hero Card Preto Fosco */}
        <section className="relative flex flex-col justify-between rounded-[22px] border border-white/[0.08] bg-[#111215] p-6 text-white shadow-[0_12px_30px_rgba(17,18,21,0.14)] sm:p-7 xl:col-span-7">
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[22px]" aria-hidden="true">
            <div
              className="absolute -right-12 -top-12 h-56 w-56 rounded-full opacity-20 blur-3xl"
              style={{ background: 'radial-gradient(circle, var(--primary) 0%, transparent 70%)' }}
            />
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/80">
              <IoStatsChartOutline size={15} className="text-primary-ink" />
              <span>Receita do Mês</span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.07] px-3 py-1 text-[11px] font-medium text-white/80">
              <span>Este mês</span>
              <span className="text-[#34D399]">
                • {paymentsReceived > 0 ? `${fmtCurrency(avgTicket)} / pag.` : 'Em andamento'}
              </span>
            </span>
          </div>

          <div className="relative z-10 mt-5">
            <div className="text-[32px] font-bold leading-none tracking-tight text-white tabular-nums sm:text-[44px]">
              {fmtCurrency(monthlyRevenue)}
            </div>
            <p className="mt-2.5 text-[13px] font-medium text-white/55">
              {paymentsReceived > 0
                ? `${formatInt(paymentsReceived)} pagamentos recebidos`
                : 'Nenhum pagamento recebido neste mês'}
            </p>
          </div>

          {/* Gráfico real diário do mês com toast ao passar o mouse */}
          <div className="relative z-10">
            <MonthlyRevenueChart data={m.daily_revenue} />
          </div>
        </section>

        {/* Card Branco: Clientes & Contratos com Medidor Radial */}
        <section className="provix-panel flex flex-col justify-between xl:col-span-5">
          <div className="mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800 dark:text-white/90">
            <IoPeopleOutline size={16} className="text-gray-600 dark:text-white/70" />
            <span>Clientes &amp; Contratos</span>
          </div>

          <div className="flex flex-1 flex-col items-center justify-between gap-6 sm:flex-row">
            {/* Medidor radial minimalista */}
            <div className="flex flex-col items-center">
              <div className="relative flex h-[136px] w-[136px] items-center justify-center">
                <svg viewBox="0 0 120 120" className="h-full w-full -rotate-[79deg]">
                  <circle
                    cx="60"
                    cy="60"
                    r={radialRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="9"
                    className="text-gray-100 dark:text-white/10"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={radialRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={radialCircumference}
                    strokeDashoffset={radialStrokeOffset}
                    className="text-[#111215] transition-all duration-700 ease-out dark:text-white"
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-[26px] font-bold tracking-tight text-gray-900 tabular-nums dark:text-white">
                    {activePct}%
                  </span>
                </div>
              </div>
              <span className="mt-2 text-xs font-medium text-gray-500 dark:text-white/55">
                Total: {formatInt(totalClients)} clientes
              </span>
            </div>

            {/* Coluna de métricas */}
            <div className="flex w-full flex-1 flex-col justify-center gap-5 sm:pl-2">
              <div>
                <div className="text-[36px] font-bold leading-none tracking-tight text-gray-900 tabular-nums dark:text-white">
                  {formatInt(activeClients)}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-medium text-gray-600 dark:text-white/70">
                    Clientes Ativos
                  </span>
                  {newClientsMonth > 0 ? (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                      +{formatInt(newClientsMonth)} este mês
                    </span>
                  ) : (
                    <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-medium text-gray-500 dark:bg-white/[0.06] dark:text-white/50">
                      0 novos este mês
                    </span>
                  )}
                </div>
              </div>

              <div className="border-t border-black/[0.06] pt-4 dark:border-white/[0.07]">
                <div className="text-[28px] font-bold leading-none tracking-tight text-gray-900 tabular-nums dark:text-white">
                  {formatInt(activeContracts)}
                </div>
                <p className="mt-1.5 text-[12.5px] font-medium text-gray-500 dark:text-white/55">
                  Contratos Ativos ({formatInt(contractsDueToday)} vencendo hoje)
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Linha 2: Visão Financeira + Equipamento com TR069 */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Visão Financeira */}
        <section className="provix-panel flex flex-col justify-between xl:col-span-8">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-gray-800 dark:text-white/90">
              Visão Financeira
            </h2>
            <p className="mt-1 text-xs text-gray-500 dark:text-white/50">
              Faturas &amp; Fluxo em Aberto
            </p>
          </div>

          {/* Barra proporcional horizontal */}
          <div className="my-5 flex h-3 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.08]">
            {pendingBarPct > 0 && (
              <div
                className="h-full bg-[#111215] transition-all duration-500 dark:bg-white"
                style={{ width: `${Math.max(pendingBarPct, 2)}%` }}
                title={`Faturas Pendentes: ${formatInt(pendingInvoices)}`}
              />
            )}
            {overdueBarPct > 0 && (
              <div
                className="h-full border-l border-white/60 bg-[#F5B747] transition-all duration-500 dark:border-[#15171C]"
                style={{ width: `${Math.max(overdueBarPct, 2)}%` }}
                title={`Faturas Vencidas: ${formatInt(overdueInvoices)}`}
              />
            )}
            {cancelledBarPct > 0 && (
              <div
                className="h-full border-l border-white/60 bg-[#EF5350] transition-all duration-500 dark:border-[#15171C]"
                style={{ width: `${Math.max(cancelledBarPct, 2)}%` }}
                title={`Faturas Canceladas: ${formatInt(cancelledInvoices)}`}
              />
            )}
          </div>

          {/* 3 colunas de faturas */}
          <div className="grid grid-cols-1 gap-4 divide-y divide-black/[0.06] sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-white/[0.07]">
            <div className="pt-2 sm:pr-4 sm:pt-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-white/45">
                Faturas Pendentes
              </div>
              <div className="mt-1.5 text-[28px] font-bold leading-none text-gray-900 tabular-nums dark:text-white">
                {formatInt(pendingInvoices)}
              </div>
              <div className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                {fmtCurrency(pendingAmount)} em aberto
              </div>
            </div>

            <div className="pt-3 sm:px-4 sm:pt-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-white/45">
                Faturas Vencidas
              </div>
              <div className="mt-1.5 text-[28px] font-bold leading-none text-gray-900 tabular-nums dark:text-white">
                {formatInt(overdueInvoices)}
              </div>
              <div className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                {fmtCurrency(overdueAmount)} em atraso
              </div>
            </div>

            <div className="pt-3 sm:pl-4 sm:pt-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-white/45">
                Faturas Canceladas
              </div>
              <div className="mt-1.5 text-[28px] font-bold leading-none text-gray-900 tabular-nums dark:text-white">
                {formatInt(cancelledInvoices)}
              </div>
              <div className="mt-1.5 text-xs font-medium text-gray-500 dark:text-white/50">
                {fmtCurrency(cancelledAmount)} cancelados
              </div>
            </div>
          </div>
        </section>

        {/* Equipamento com TR069 */}
        <div className="xl:col-span-4">
          <Tr069EquipmentCard />
        </div>
      </div>

      {!loading && isProvider && <DashboardInsights permissions={permissions} />}

      {/* Linha 3: Clientes sem Fatura + Ocorrências Abertas */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <ClientsWithoutInvoiceWidget />
        </div>

        <section className="provix-panel flex flex-col justify-between xl:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">
                Ocorrências Abertas
              </h2>
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#F5F6F8] px-2 text-xs font-semibold text-gray-700 tabular-nums dark:bg-white/10 dark:text-white/85">
                {formatInt(openOccurrences)}
              </span>
            </div>
            <Link href="/os" className="provix-panel-link">
              <span>Ver todas</span>
              <IoArrowForwardOutline size={13} />
            </Link>
          </div>

          <div className="mt-4">
            <div className="text-[36px] font-bold leading-none tracking-tight text-gray-900 tabular-nums dark:text-white">
              {formatInt(openOccurrences)}
            </div>
            <p className="mt-2 text-xs font-medium text-gray-500 dark:text-white/55">
              {occurrencesInProgress > 0
                ? `${formatInt(occurrencesInProgress)} em andamento`
                : 'Nenhuma pendente'}
            </p>
            <div className="mt-2.5">
              {occurrencesInProgress === 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                  <IoCheckmarkOutline size={12} />
                  Regularizado
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">
                  Em atendimento
                </span>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Linha 4: Clientes por NAS + Equipamento Pendente de Recolhimento */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <NasConnectionsWidget />
        </div>
        <div className="xl:col-span-4">
          <PendingCollectionWidget />
        </div>
      </div>

      {/* Linha 5: Últimos Clientes + Atividade Recente */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="provix-panel xl:col-span-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">
              Últimos Clientes
            </h2>
            <Link href="/clientes" className="provix-panel-link">
              <span>Ver todos</span>
              <IoArrowForwardOutline size={13} />
            </Link>
          </div>

          {recentClients.length === 0 ? (
            <p className="py-6 text-center text-sm provix-label">Nenhum cliente cadastrado</p>
          ) : (
            <div>
              {recentClients.map((client) => (
                <Link
                  key={client.id}
                  href={`/clientes/${client.id}`}
                  className="provix-list-row transition-opacity hover:opacity-80"
                >
                  <div className="provix-avatar-sm">{initials(client.name)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold text-gray-900 dark:text-white">
                      {client.name}
                    </div>
                    <div className="truncate text-[11px] font-medium text-gray-500 dark:text-white/50">
                      {client.plan_name || 'Sem contrato'}
                    </div>
                  </div>
                  <StatusBadge status={client.status} />
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="provix-panel xl:col-span-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">
              Atividade Recente
            </h2>
            <Link href="/relatorios" className="provix-panel-link">
              <span>Ver todos</span>
              <IoArrowForwardOutline size={13} />
            </Link>
          </div>

          {activity.length === 0 ? (
            <p className="py-6 text-center text-sm provix-label">Nenhuma atividade registrada</p>
          ) : (
            <div>
              {activity.map((log) => {
                const dotColor = getActivityDotColor(log.action || '');
                return (
                  <div key={log.id} className="provix-list-row justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span
                        className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full"
                        style={{ backgroundColor: dotColor }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-semibold text-gray-900 dark:text-white">
                          {log.action}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-gray-500 dark:text-white/50">
                          {log.user_name || 'Sistema'}
                          {log.related_object ? ` — ${log.related_object}` : ''}
                        </div>
                      </div>
                    </div>
                    <span className="flex-shrink-0 whitespace-nowrap text-[11px] font-medium text-gray-400 dark:text-white/40">
                      {formatRelativeTime(log.minutes_ago ?? 0, log.created_at)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
