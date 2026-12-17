'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Activity, ArrowRight, BellRing, CheckCircle2, Loader2 } from 'lucide-react';
import api from '@/lib/api';
import { getPreRegistrations, type PreRegistrationStatus } from '@/lib/pre-registration-api';
import { canAccessPath } from '@/lib/module-access';
import type { UserPermissions } from '@/lib/permissions';

type Health = {
  olts: Array<{ reachable: number | null; last_polled_at: string | null; monitor_enabled: number; last_error: string | null }>;
  pons: Array<{ oper_status: string }>;
  counts: Record<'online' | 'los' | 'offline' | 'power_off' | 'total' | 'active_alarms', string | number | null>;
};
type Funnel = { total: number; approved: number; pending: number; rejected: number };
type Churn = {
  trackingSince: string | null;
  months: Array<{
    month: string;
    metrics: null | { partial: boolean; opening: number; activations: number; cancellations: number; net: number; rate: number | null };
  }>;
};

const muted = 'text-[var(--muted-foreground)]';
const border = 'rounded-xl border border-[var(--border)]';
const darkPanel = 'rounded-xl bg-[#131519] text-white dark:bg-[#0e1014]';
const badge = 'rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 text-xs font-medium';
const green = 'text-emerald-700 dark:text-emerald-400';
const red = 'text-red-600 dark:text-red-400';
const number = (value: number) => value.toLocaleString('pt-BR');
const percent = (value: number, digits = 1) => value.toLocaleString('pt-BR', { maximumFractionDigits: digits }) + '%';

const loadHealth = (signal: AbortSignal) => api.get<Health>('/isp/monitoramento', { signal });
const loadChurn = (signal: AbortSignal) => api.get<Churn>('/isp/dashboard/churn', { signal });

async function loadFunnel(signal: AbortSignal) {
  async function count(status: PreRegistrationStatus): Promise<number> {
    const { data } = await getPreRegistrations({ page: 1, limit: 1, status }, signal);
    if (!Number.isSafeInteger(data?.total) || data.total < 0) throw new Error('Total de pré-cadastros inválido.');
    return data.total;
  }

  const [approved, pending, rejected] = await Promise.all([
    count('approved'), count('pending'), count('rejected'),
  ]);
  return { data: { approved, pending, rejected, total: approved + pending + rejected } };
}

function Widget<T>({ title, fetchData, children, refresh = 300000 }: {
  title: string; fetchData: (signal: AbortSignal) => Promise<{ data: T }>; children: (data: T) => ReactNode; refresh?: number;
}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function load() {
      try {
        const response = await fetchData(controller.signal);
        if (!controller.signal.aborted) {
          if (!response.data) throw new Error();
          setData(response.data);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(load, refresh);
      }
    }
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [fetchData, refresh, attempt]);

  return (
    <section aria-label={title} className="provix-table-wrap flex min-w-0 flex-col text-[13px] text-[var(--foreground)] tabular-nums">
      {error || !data ? (
        <div className="flex min-h-56 flex-1 flex-col p-5">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <div className={`m-auto text-center ${muted}`}>
            {error ? <>
              <p>Não foi possível carregar os dados.</p>
              <button type="button" className="mt-2 underline" onClick={() => { setData(null); setError(false); setAttempt(a => a + 1); }}>Tentar novamente</button>
            </> : <Loader2 aria-label="Carregando" className="animate-spin" />}
          </div>
        </div>
      ) : children(data)}
    </section>
  );
}

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="mt-auto flex items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-4 font-medium hover:underline">{children}<ArrowRight size={15} /></Link>;
}

function Bar({ value, total, color, slim = false }: { value: number; total: number; color: string; slim?: boolean }) {
  return (
    <span aria-hidden="true" className={`overflow-hidden rounded-full bg-gray-100 dark:bg-white/10 ${slim ? 'h-1.5' : 'h-4'}`}>
      <span className={`block h-full rounded-full ${color}`} style={{ width: total ? `${value * 100 / total}%` : 0, minWidth: value ? 4 : 0 }} />
    </span>
  );
}

function NetworkHealth({ data }: { data: Health }) {
  const { olts, pons, counts } = data;
  const monitored = olts.filter(olt => Number(olt.monitor_enabled) === 1);
  const recent = monitored.filter(olt => olt.last_polled_at && Date.now() - Date.parse(olt.last_polled_at) < 600000);
  const healthy = recent.length > 0 && recent.length === monitored.length && recent.every(olt => !olt.last_error);
  const onlineOlts = recent.filter(olt => Number(olt.reachable) === 1).length;
  const down = pons.filter(pon => pon.oper_status === 'down').length;
  const total = Number(counts.total);
  const alarms = counts.active_alarms == null ? null : Number(counts.active_alarms);
  const rate = total ? Number(counts.online) / total : 0;
  const rows = [
    ['Online', Number(counts.online), 'bg-emerald-500'],
    ['LOS', Number(counts.los), 'bg-red-500'],
    ['Sem energia', Number(counts.power_off), 'bg-amber-400'],
    ['Offline', Number(counts.offline), 'bg-gray-400'],
  ] as const;
  const unknown = total - rows.reduce((sum, [, value]) => sum + value, 0);
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-2 p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><Activity size={19} className="text-emerald-500" />Saúde da rede</h2>
        <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${healthy ? 'bg-emerald-500/10 ' + green : 'bg-amber-400/15 text-amber-700 dark:text-amber-300'}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
          {healthy ? 'Monitorada' : !monitored.length ? 'Sem monitoramento' : !recent.length ? 'Sem leitura recente' : 'Leitura parcial'}
        </span>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(138px,1.1fr)] gap-3 px-4 pb-5">
        <div className={`relative grid min-h-32 place-items-center p-2 ${darkPanel}`} title="Percentual de ONUs online no último inventário">
          <svg viewBox="0 0 112 112" className="w-full max-w-32 -rotate-90" aria-hidden="true">
            <circle cx="56" cy="56" r="46" fill="none" stroke="#2b3038" strokeWidth="7" />
            {rate > 0 && <circle cx="56" cy="56" r="46" pathLength="100" fill="none" stroke="#13c88d" strokeWidth="7" strokeLinecap="round"
              strokeDasharray={`${rate * 100} 100`} className="drop-shadow-[0_0_4px_rgba(16,185,129,0.32)]" />}
          </svg>
          <div className="absolute text-center">
            <strong className="text-lg tracking-tight 2xl:text-xl">{total ? percent(rate * 100) : '—'}</strong>
            <p className="text-[11px] text-gray-400">online</p>
          </div>
        </div>
        <dl className={`${border} grid divide-y divide-[var(--border)] bg-gray-50 text-xs dark:bg-white/[.025] [&>div]:flex [&>div]:items-center [&>div]:justify-between [&>div]:gap-1 [&>div]:px-2.5 [&_dd]:flex [&_dd]:items-center [&_dd]:gap-1 [&_dd]:font-semibold`}>
          <div><dt className={muted}>OLTs online</dt><dd>{recent.length ? onlineOlts : '—'}/{monitored.length}
            {onlineOlts > 0 && onlineOlts === monitored.length && <CheckCircle2 className="text-emerald-500" size={12} />}</dd></div>
          <div><dt className={muted}>PONs inativas</dt><dd className={down ? 'text-amber-600 dark:text-amber-400' : ''}>{pons.length ? number(down) : '—'}</dd></div>
          <div><dt className={muted}>Alarmes ativos</dt><dd className={alarms ? red : ''}>{alarms == null ? '—' : number(alarms)}{!!alarms && <BellRing size={12} />}</dd></div>
        </dl>
      </div>
      <div className="grid flex-1 grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 border-t border-[var(--border)] px-5 py-4">
        {[...rows, ...unknown > 0 ? [['Sem leitura', unknown, 'bg-slate-400'] as const] : []].map(([label, value, color]) => (
          <div className="contents" key={label}>
            <span className={`flex items-center gap-2 ${muted}`}><span className={`h-2 w-2 rounded-full ${color}`} />{label}</span>
            <Bar value={value} total={total} color={color} slim />
            <strong className="text-right font-semibold">{number(value)}</strong>
          </div>
        ))}
      </div>
      <FooterLink href="/rede/monitoramento">Abrir monitoramento</FooterLink>
    </>
  );
}

function PreRegistrationFunnel({ data }: { data: Funnel }) {
  const rows = [
    ['Recebidos', data.total, 'bg-[#131519] dark:bg-gray-200'],
    ['Aprovados', data.approved, 'bg-emerald-500'],
    ['Pendentes', data.pending, 'bg-amber-500'],
    ['Recusados', data.rejected, 'bg-red-500'],
  ] as const;
  return (
    <>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Funil de pré-cadastros</h2>
          <span className={badge}>Acumulado</span>
        </header>
        <div className={`${border} grid flex-1 grid-cols-[auto_1fr_auto] items-center gap-x-3 px-3`}>
          {rows.map(([label, value, color], i) => (
            <div key={label} className={`col-span-full grid h-full min-h-12 grid-cols-subgrid items-center ${i ? 'border-t border-[var(--border)]' : ''}`}>
              <span>{label}</span>
              <Bar value={value} total={data.total} color={color} />
              <strong className="text-right font-semibold">{number(value)}</strong>
            </div>
          ))}
        </div>
        <div className={`${darkPanel} flex items-center justify-between gap-2 p-4`}>
          <span className="text-gray-300">Taxa de aprovação</span>
          <strong className="text-2xl tracking-tight">{data.total ? percent(data.approved * 100 / data.total) : '—'}</strong>
        </div>
      </div>
      <FooterLink href="/pre-cadastro">Ver pré-cadastros</FooterLink>
    </>
  );
}

function monthLabel(month: string, short = false) {
  const date = new Date(month + '-01T12:00:00Z');
  const name = date.toLocaleString('pt-BR', { month: short ? 'short' : 'long', timeZone: 'UTC' }).replace('.', '');
  return name[0].toUpperCase() + name.slice(1);
}

function MonthlyChurn({ data }: { data: Churn }) {
  const [choice, setChoice] = useState('');
  const { months, trackingSince } = data;
  const index = choice ? months.findIndex(item => item.month === choice) : -1;
  const active = index < 0 ? months.length - 1 : index;
  const current = months[active];
  const metrics = current?.metrics;
  const previous = months[active - 1]?.metrics;
  const delta = metrics?.rate != null && !metrics.partial && previous?.rate != null && !previous.partial
    ? Number((metrics.rate - previous.rate).toFixed(2)) : null;
  const peak = Math.max(...months.map(item => item.metrics?.rate ?? 0), 0.01);
  const formatRate = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <div className="flex h-full flex-col gap-3 p-5">
      <header className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">Churn mensal</h2>
        {current && <span className={badge}>{monthLabel(current.month)}</span>}
      </header>
      {!metrics ? <p className={`m-auto text-center ${muted}`}>Histórico de contratos ainda indisponível.</p> : (
        <>
          <div className={`${darkPanel} flex flex-wrap items-center justify-between gap-1 px-4 py-3`} title="Contratos cancelados divididos pela base ativa no início do período">
            <strong className="text-3xl tracking-tight">{metrics.rate == null ? '—' : formatRate(metrics.rate) + '%'}</strong>
            {delta != null && <span className={`rounded-full px-2 py-1 text-xs font-semibold ${delta > 0 ? 'bg-red-500/15 text-red-300' : 'bg-emerald-500/15 text-emerald-300'}`} title="Variação em relação ao mês anterior">
              {delta < 0 ? '↓' : delta > 0 ? '↑' : '='} {formatRate(Math.abs(delta))} p.p.
            </span>}
            {metrics.partial && trackingSince && <span title={trackingSince} className="text-xs text-gray-300">Parcial desde {trackingSince.slice(0, 10).split('-').reverse().join('/')}</span>}
          </div>
          <dl className={`${border} grid flex-1 divide-y divide-[var(--border)] px-3 [&>div]:flex [&>div]:min-h-9 [&>div]:items-center [&>div]:justify-between [&_dd]:font-semibold`}>
            <div><dt>Base inicial</dt><dd>{number(metrics.opening)}</dd></div>
            <div><dt>Cancelamentos</dt><dd>{number(metrics.cancellations)}</dd></div>
            <div><dt>Novas ativações</dt><dd>{number(metrics.activations)}</dd></div>
            <div><dt>Crescimento líquido</dt><dd className={metrics.net > 0 ? green : metrics.net < 0 ? red : ''}>{metrics.net > 0 ? '+' : ''}{number(metrics.net)}</dd></div>
          </dl>
          <div className={`${border} grid grid-cols-6 gap-2 bg-gray-50 px-3 py-2 dark:bg-white/[.025]`} role="group" aria-label="Churn por mês">
            {months.map(({ month, metrics: item }, i) => {
              const label = monthLabel(month) + ' ' + month.slice(0, 4) + ' · ' + (!item ? 'Sem histórico' : item.rate == null ? 'Sem base inicial' : formatRate(item.rate) + '%');
              return (
                <button key={month} type="button" disabled={!item} title={label} aria-label={label} aria-pressed={i === active}
                  onClick={() => setChoice(i === months.length - 1 ? '' : month)} className="text-[11px] disabled:opacity-60 aria-pressed:font-bold">
                  <span className="mb-1 flex h-16 items-end justify-center border-b border-[var(--border)]">
                    {item?.rate == null ? '—' : item.rate === 0 ? '0%' : (
                      <span className={`w-3/4 rounded-t-md ${i === active ? 'bg-emerald-500' : 'bg-gray-300 hover:bg-gray-400 dark:bg-gray-600'}`}
                        style={{ height: Math.max(4, 100 * item.rate / peak) + '%' }} />
                    )}
                  </span>
                  {monthLabel(month, true)}
                </button>
              );
            })}
          </div>
          {(!metrics.opening || months.some(m => !m.metrics)) && (
            <p className={`text-[11px] ${muted}`}>{!metrics.opening ? 'Taxa indisponível sem contratos ativos no início.' : '— indica mês sem histórico ou sem base inicial.'}</p>
          )}
        </>
      )}
    </div>
  );
}

export function DashboardInsights({ permissions }: { permissions?: UserPermissions }) {
  const network = canAccessPath(permissions, '/rede/monitoramento');
  const contracts = canAccessPath(permissions, '/contratos');
  const clients = canAccessPath(permissions, '/pre-cadastro');
  if (!network && !contracts && !clients) return null;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-5">
      {network && <Widget<Health> fetchData={loadHealth} title="Saúde da rede" refresh={60000}>
        {data => <NetworkHealth data={data} />}
      </Widget>}
      {contracts && <Widget<Churn> fetchData={loadChurn} title="Churn mensal">
        {data => <MonthlyChurn data={data} />}
      </Widget>}
      {clients && <Widget<Funnel> fetchData={loadFunnel} title="Funil de pré-cadastros">
        {data => <PreRegistrationFunnel data={data} />}
      </Widget>}
    </div>
  );
}
