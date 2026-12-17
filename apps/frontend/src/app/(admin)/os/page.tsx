'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, ChevronDown, CircleDot, ClipboardList, Loader2, MapPin, PlayCircle, Search } from 'lucide-react';
import api from '@/lib/api';
import { clientFichaPath } from '@/lib/client-ficha-tabs';
import { useAuth } from '@/hooks/useAuth';

const statuses = [
  { key: 'open', label: 'Abertas', single: 'Aberta', icon: CircleDot, color: '#F5A817', badge: 'bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-300' },
  { key: 'in_progress', label: 'Em execução', single: 'Em execução', icon: PlayCircle, color: '#4285ED', badge: 'bg-blue-100 text-blue-800 dark:bg-blue-400/15 dark:text-blue-300' },
  { key: 'closed', label: 'Encerradas', single: 'Encerrada', icon: CheckCircle2, color: '#15B58A', badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300' },
] as const;

type Status = typeof statuses[number];
type Counts = Record<Status['key'], number>;
type Item = {
  occurrence_id: number;
  client_id: number;
  client_name: string;
  pop_id: number | null;
  pop_name: string | null;
  os_id: number | null;
  os_number: string | null;
  os_reason: string | null;
};

const muted = 'text-[var(--muted-foreground)]';
const chip = 'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium';
const neutral = `${chip} border border-[var(--border)] bg-[var(--muted)]`;
const action = 'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-[var(--input)] px-3 py-1.5 text-[13px] font-medium shadow-sm hover:bg-[var(--muted)]';

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function groupPops(items: Item[]) {
  const groups = new Map<string, { id: string; name: string; occurrences: Set<number> }>();
  for (const item of items) {
    const id = String(item.pop_id ?? 'none');
    const group = groups.get(id) ?? { id, name: item.pop_name || 'Sem POP', occurrences: new Set<number>() };
    group.occurrences.add(item.occurrence_id);
    groups.set(id, group);
  }
  return Array.from(groups.values()).sort((a, b) => b.occurrences.size - a.occurrences.size);
}

function orderPath(item: Item) {
  const path = clientFichaPath(item.client_id, 'ocorrencias');
  return `${path}&ocorrencia=${item.occurrence_id}${item.os_id ? '&os=' + item.os_id : ''}`;
}

function ClientRow({ orders, status }: { orders: Item[]; status: Status }) {
  const [expanded, setExpanded] = useState(false);
  const first = orders[0];
  const name = first.client_name || 'Cliente sem nome';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  return (
    <li className="px-4 py-3.5 sm:px-6">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gray-200 text-xs font-semibold uppercase text-gray-600 dark:bg-white/10 dark:text-gray-200">{initials}</span>
        <span className="min-w-0 flex-1 basis-1/2 break-words text-sm font-semibold uppercase sm:basis-0">{name}</span>
        <span className={`${chip} ${status.badge}`}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: status.color }} />
          {status.single}
        </span>
        {orders.length === 1 ? (
          <Link prefetch={false} href={orderPath(first)} className={`${action} ml-auto sm:ml-2`}>
            {first.os_id ? 'Ver OS' : 'Ver ocorrência'} <ArrowRight size={14} />
          </Link>
        ) : (
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className={`${action} ml-auto sm:ml-2`}>
            Ver OS ({orders.length}) <ChevronDown size={14} className={expanded ? 'rotate-180' : ''} />
          </button>
        )}
      </div>
      {orders.length > 1 && expanded && (
        <div className="ml-11 mt-2 sm:ml-12">
          {orders.map(item => (
            <Link key={item.occurrence_id + '-' + item.os_id} prefetch={false} href={orderPath(item)} className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-[var(--muted)] p-3 text-[13px] hover:underline">
              {[item.os_id ? `OS #${item.os_number || item.os_id}` : `Ocorrência #${item.occurrence_id}`, item.os_reason, item.pop_name].filter(Boolean).join(' · ')}
              <ArrowRight size={14} className="shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </li>
  );
}

function Summary({ counts, total, percentage, top, selected }: {
  counts: Counts;
  total: number;
  percentage: string;
  top?: ReturnType<typeof groupPops>[number];
  selected: Status;
}) {
  const open = total ? counts.open / total * 100 : 0;
  const pending = total ? (counts.open + counts.in_progress) / total * 100 : 0;
  const gradient = `conic-gradient(${statuses[2].color} 0% ${100 - pending}%, ${statuses[1].color} 0% ${100 - open}%, ${statuses[0].color} 0%)`;
  return (
    <aside className="provix-card flex min-w-0 flex-col gap-5 xl:sticky xl:top-0 xl:self-start">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Resumo das OS</h2>
        <span className={neutral}>Total: {total}</span>
      </div>
      <div className="mx-auto my-1 aspect-square w-44 max-w-full rounded-full p-3.5" style={{ background: total ? gradient : 'var(--muted)' }}>
        <div className="flex h-full flex-col items-center justify-center rounded-full bg-[var(--card)]">
          <strong className="text-3xl tracking-tight">{percentage}</strong>
          <span className={`text-sm ${muted}`}>concluídas</span>
        </div>
      </div>
      <dl className="divide-y divide-[var(--border)] text-sm">
        {statuses.map(status => (
          <div className="flex justify-between gap-2 py-3" key={status.key}>
            <dt className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: status.color }} />{status.label}</dt>
            <dd className="font-semibold">{counts[status.key]}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)] p-3">
        <MapPin size={19} className={muted} />
        <div className="min-w-0 flex-1">
          <p className={`text-[11px] font-medium uppercase ${muted}`}>POP com mais OS</p>
          <p className="break-words text-[13px] font-semibold uppercase">{top?.name || '—'}</p>
        </div>
        {top && <span className="text-xs">{top.occurrences.size} de {counts[selected.key]} {selected.label.toLowerCase()}</span>}
      </div>
    </aside>
  );
}

export default function OsBoardPage() {
  const { user } = useAuth();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [selected, setSelected] = useState<Status>(statuses[0]);
  const [items, setItems] = useState<Item[] | null>(null);
  const [pop, setPop] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [countsError, setCountsError] = useState(false);
  const [listError, setListError] = useState(false);
  const error = countsError || listError;
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setCountsError(false);
    api.get<Counts>('/isp/os/board', { signal })
      .then(({ data }) => { if (!signal.aborted) setCounts(data); })
      .catch(() => { if (!signal.aborted) setCountsError(true); });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setListError(false);
    api.get<Item[]>('/isp/os/board/clients', { params: { status: selected.key }, signal })
      .then(({ data }) => { if (!signal.aborted) setItems(data); })
      .catch(() => { if (!signal.aborted) setListError(true); });
    return () => controller.abort();
  }, [selected, retry]);

  const pops = useMemo(() => groupPops(items ?? []), [items]);
  const top = pops.find(group => group.id !== 'none');
  const current = pop ? pops.find(group => group.id === pop) : top ?? pops[0];
  const groups = useMemo(() => {
    const result = new Map<number, Item[]>();
    const search = normalize(query.trim());
    for (const item of items ?? []) {
      if (pop && String(item.pop_id ?? 'none') !== pop) continue;
      if (search && !normalize(item.client_name || '').includes(search)) continue;
      const orders = result.get(item.client_id) ?? [];
      orders.push(item);
      result.set(item.client_id, orders);
    }
    return Array.from(result.values());
  }, [items, query, pop]);

  const total = counts ? counts.open + counts.in_progress + counts.closed : 0;
  const percentage = (total && counts ? counts.closed / total : 0).toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
  const pageSize = 10;
  const pages = Math.ceil(groups.length / pageSize);
  const visible = groups.slice((page - 1) * pageSize, page * pageSize);

  function filterPop(id: string) {
    setPop(id);
    setPage(1);
  }

  return (
    <div className="space-y-5 pb-4 text-[var(--foreground)]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className={`flex items-center gap-2 text-xs ${muted}`}>
            <Link href="/dashboard" className="hover:underline">Dashboard</Link> /
            <h1 className="font-semibold text-[var(--foreground)]">Ordens de Serviço</h1>
          </div>
          <p className={`mt-1 text-sm ${muted}`}>{user?.role === 'technician' ? 'Apenas as ordens de serviço atribuídas a você.' : 'Selecione um cartão para filtrar os clientes por status.'}</p>
        </div>
        <select aria-label="Filtrar POP" disabled={!pops.length} value={pop} onChange={e => filterPop(e.target.value)} className="max-w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm shadow-sm disabled:opacity-60 sm:max-w-64">
          <option value="">{pop ? 'Todos os POPs' : 'Filtrar POP'}</option>
          {pops.map(group => <option key={group.id} value={group.id}>{group.name} ({group.occurrences.size})</option>)}
        </select>
      </header>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
        {statuses.map(status => {
          const active = selected.key === status.key;
          const Icon = status.icon;
          return (
            <button
              key={status.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                if (active) return;
                setItems(null);
                setSelected(status);
                filterPop('');
              }}
              className={`flex min-w-0 flex-col justify-between gap-3 rounded-2xl border p-3 text-left shadow-sm transition-colors sm:p-5 ${active ? 'border-transparent bg-[#111215] text-white dark:border-white/25 dark:bg-[#292C33]' : 'border-[var(--border)] bg-[var(--card)] hover:border-gray-400'}`}
            >
              <span className="flex w-full items-center gap-2">
                <span className={`mr-auto text-[11px] font-medium uppercase sm:text-xs ${active ? 'text-white/75' : muted}`}>{status.label}</span>
                {active && <span className={`${chip} hidden bg-white/10 text-white sm:inline-flex`}><span className="h-1.5 w-1.5 rounded-full" style={{ background: status.color }} /> Ativo</span>}
                <span className={`rounded-lg p-1.5 ${active ? 'bg-white/10 dark:text-white' : status.badge}`}>
                  <Icon size={18} className={active ? 'text-[var(--status-color)]' : ''} style={{ '--status-color': status.color } as React.CSSProperties} />
                </span>
              </span>
              <strong className="text-3xl tracking-tight sm:text-4xl">{counts?.[status.key] ?? '—'}</strong>
              <span className={`flex min-h-6 w-full flex-wrap items-center justify-between gap-1 text-xs ${active ? 'text-white/75' : muted}`}>
                {active ? 'Exibindo clientes' : 'Ver clientes'}
                {status.key === 'closed' && counts && <span className={`${chip} ${active ? 'bg-white/15 text-white' : status.badge}`}>{percentage}</span>}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={!!pop}
          disabled={!current}
          onClick={() => filterPop(pop ? '' : current?.id || '')}
          className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-left shadow-sm enabled:hover:border-gray-400 aria-pressed:ring-1 aria-pressed:ring-[var(--primary-ink)] dark:aria-pressed:ring-white/25 dark:aria-pressed:bg-[#292C33] sm:p-5"
        >
          <span className="flex w-full items-center gap-2">
            <span className={`mr-auto truncate text-xs font-medium uppercase ${muted}`} title={current?.name}>{current?.name || 'Sem POP'}</span>
            <span className={`${neutral} hidden sm:inline-flex`}>POP</span>
            <span className="rounded-lg bg-primary/10 p-1.5 text-primary-ink"><MapPin size={18} /></span>
          </span>
          <strong className="text-3xl tracking-tight sm:text-4xl">{items ? current?.occurrences.size ?? 0 : '—'}</strong>
          <span className={`flex min-h-6 items-center text-xs ${muted}`}>{pop ? 'Limpar filtro de POP' : 'OS neste POP'}</span>
        </button>
      </div>

      {error && (
        <p role="alert" className="provix-card text-sm">
          Não foi possível carregar os dados. <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>Tentar novamente</button>
        </p>
      )}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,2.05fr)_minmax(310px,1fr)] xl:items-start">
        <section className="flex min-w-0 flex-col overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--card)] shadow-sm xl:min-h-[510px]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-4 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              <ClipboardList size={20} />
              <h2 className="font-semibold">Clientes com OS {selected.single.toLowerCase()}</h2>
              {counts && <span className={neutral}>{counts[selected.key]} {counts[selected.key] === 1 ? selected.single.toLowerCase() : selected.label.toLowerCase()}</span>}
            </div>
            <label className="relative w-full sm:w-56">
              <Search size={16} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
              <input type="search" aria-label="Buscar cliente" placeholder="Buscar cliente..." value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} className="w-full rounded-lg border border-[var(--input)] bg-transparent py-2 pl-9 pr-2 text-sm outline-none focus:ring-2 focus:ring-gray-400/40" />
            </label>
          </header>
          {!items ? (
            !listError && <Loader2 aria-label="Carregando clientes" className="mx-auto my-14 animate-spin text-primary-ink" />
          ) : visible.length ? (
            <ul className="divide-y divide-[var(--border)]">
              {visible.map(orders => <ClientRow key={orders[0].client_id} orders={orders} status={selected} />)}
            </ul>
          ) : (
            <p className={`p-10 text-center text-sm ${muted}`}>{pop || query ? 'Nenhum cliente encontrado com esses filtros.' : 'Nenhuma OS neste status.'}</p>
          )}
          <footer className={`mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--muted)] px-5 py-4 text-xs ${muted}`}>
            <span aria-live="polite">{items && `${groups.length} ${groups.length === 1 ? 'cliente encontrado' : 'clientes encontrados'}`}{counts && ` · ${counts[selected.key]} OS ${counts[selected.key] === 1 ? selected.single.toLowerCase() : selected.label.toLowerCase()} no total`}</span>
            {pages > 1 && (
              <div className="flex items-center gap-3">
                <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">Anterior</button>
                {page} / {pages}
                <button type="button" disabled={page === pages} onClick={() => setPage(page + 1)} className="disabled:opacity-40">Próxima</button>
              </div>
            )}
          </footer>
        </section>
        {counts && <Summary counts={counts} total={total} percentage={percentage} selected={selected} top={top} />}
      </div>
    </div>
  );
}
