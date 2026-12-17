import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Search } from 'lucide-react';
import type { AlarmRow, BoardRow, OltCard, OnuRow, PonRow } from './monitor-types';

export const muted = 'text-[var(--muted-foreground)]';
export const pill = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium';
export const green = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300';
export const amber = 'bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-300';
export const red = 'bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-300';
export const field = 'h-9 min-w-0 max-w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 text-[13px] shadow-sm focus:outline-none focus:ring-2 focus:ring-gray-400/40';
export const action = 'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--input)] px-3 py-1.5 text-[13px] font-medium shadow-sm hover:bg-black/5 disabled:opacity-50 dark:hover:bg-white/10';
export const panelHeader = 'flex flex-wrap items-center gap-3 border-b border-[var(--border)] px-4 py-4 sm:px-6';
export const panelFooter = 'flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--muted)] px-4 py-3 text-[13px] sm:px-6';
export const selected = 'bg-[#14161a] text-white shadow-sm dark:bg-[#363a42] dark:ring-1 dark:ring-white/20';

export function SearchBox({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  return (
    <label className="relative block w-full sm:w-56">
      <Search size={15} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
      <input type="search" aria-label={label} value={value} onChange={event => change(event.target.value)}
        placeholder={label} className={`${field} w-full pl-9`} />
    </label>
  );
}

export function formatWhen(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';
}

function elapsed(value: string | null) {
  if (!value) return '—';
  const min = Math.floor((Date.now() - Date.parse(value)) / 60000);
  if (!Number.isFinite(min)) return '—';
  if (min < 1) return 'agora';
  return min < 60 ? `há ${min} min` : min < 1440 ? `há ${Math.floor(min / 60)} h` : `há ${Math.floor(min / 1440)} d`;
}

const labels: Record<string, string> = {
  olt_unreachable: 'OLT inacessível', pon_down: 'PON inativa', onu_los: 'LOS', onu_power_off: 'Energia', onu_offline: 'Offline',
};

export function Alarms({ alarms, onus, history }: {
  alarms: AlarmRow[]; onus: OnuRow[]; history: (id: number) => void;
}) {
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [all, setAll] = useState(false);
  const [detail, setDetail] = useState<number>();
  const tabs = ['', 'onu_offline', 'onu_los', 'onu_power_off', 'pon_down', 'olt_unreachable'];
  const rows = useMemo(() => {
    const byPosition = new Map(onus.map(onu => [`${onu.olt_id}:${onu.slot}/${onu.port}/${onu.onu_id}`, onu]));
    return alarms.map(alarm => {
      const position = [alarm.slot, alarm.port, alarm.onu_id].filter(v => v != null).join('/');
      const match = byPosition.get(`${alarm.olt_id}:${position}`);
      const onu = alarm.serial_number && match?.serial_number !== alarm.serial_number ? undefined : match;
      const name = onu?.client_name || onu?.name || alarm.serial_number || position || alarm.olt_name;
      const label = labels[alarm.alarm_type] || alarm.alarm_type;
      return { alarm, onu, position, name, label };
    });
  }, [alarms, onus]);
  const filtered = rows.filter(({ alarm, name, label, position }) =>
    (!type || alarm.alarm_type === type) &&
    [name, label, position, alarm.message, alarm.olt_name, alarm.serial_number].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  );
  const visible = all ? filtered : filtered.slice(0, 5);
  return (
    <section id="alarmes" className="provix-table-wrap scroll-mt-4">
      <div className={panelHeader}>
        <h2 className="mr-auto flex items-center gap-2 text-base font-semibold">Alarmes
          <span className={`${pill} ${alarms.length ? red : green}`}>{alarms.length}{alarms.length === 200 && '+'} ativos</span>
        </h2>
        <div className="flex max-w-full gap-0.5 overflow-auto rounded-lg border border-[var(--border)] bg-[var(--muted)] p-1">
          {tabs.map(key => {
            const count = key ? alarms.filter(a => a.alarm_type === key).length : alarms.length;
            if (!count && key && key !== type && !key.startsWith('onu_')) return null;
            return (
              <button type="button" key={key} aria-pressed={type === key} onClick={() => { setType(key); setAll(false); }}
                className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ${type === key ? selected : muted}`}>
                {labels[key] || 'Todos'} <span className="ml-1 rounded-full bg-gray-400/15 px-1.5 py-0.5 text-[11px]">{count}</span>
              </button>
            );
          })}
        </div>
        <SearchBox label="Filtrar alarme..." value={search} change={value => { setSearch(value); setAll(false); }} />
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {visible.map(({ alarm, onu, position, name, label }) => (
          <li key={alarm.id} className="px-4 py-2.5 text-[13px] sm:px-6">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 md:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_1fr_6rem_auto]">
              <span className="flex min-w-0 items-center gap-2 font-semibold"><span className="h-2 w-2 shrink-0 rounded-full bg-red-500" /><span className="truncate" title={name}>{name}</span></span>
              <span className="truncate">{[position, alarm.olt_name].filter(Boolean).join(' · ')}</span>
              <span className={`${pill} w-fit ${alarm.alarm_type === 'onu_power_off' ? amber : red}`}>{label}</span>
              <time className={muted} title={formatWhen(alarm.raised_at)}>{elapsed(alarm.raised_at)}</time>
              <button type="button" className={`${action} justify-self-start !py-1`} aria-expanded={detail === alarm.id}
                onClick={() => setDetail(detail === alarm.id ? undefined : alarm.id)}>{detail === alarm.id ? 'Fechar' : 'Ver'}</button>
            </div>
            {detail === alarm.id && (
              <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-[var(--muted)] p-3">
                <p className="min-w-0 flex-1 break-words">{alarm.message} · {formatWhen(alarm.raised_at)}</p>
                {onu && <button className={action} type="button" onClick={() => history(onu.id)}>Histórico RX</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {!filtered.length && <p className={`p-6 text-center ${muted}`}>{alarms.length ? 'Nenhum alarme com esses filtros.' : 'Nenhum alarme ativo.'}</p>}
      {filtered.length > 0 && <footer className={panelFooter}>
        <span className={muted}>Exibindo {visible.length} de {filtered.length} alarmes{alarms.length === 200 && ' · Últimos 200 ativos'}</span>
        {filtered.length > 5 && <button type="button" className="flex items-center gap-2 font-medium" onClick={() => setAll(!all)}>
          {all ? 'Mostrar menos' : `Ver todos os ${filtered.length} alarmes`} <ArrowRight size={15} />
        </button>}
      </footer>}
    </section>
  );
}

const boardLabels: Record<string, string> = { online: 'No ar', fault: 'Falha', offline: 'Fora', other: 'Outro' };
const roles: Record<string, string> = { principal: 'ativa', reserva: 'reserva' };

function portsFor(pons: PonRow[], onus: OnuRow[]) {
  const groups = new Map<string, { port?: PonRow; total: number; online: number; down: number }>();
  for (const port of pons) groups.set(`${port.slot}/${port.port}`, { port, total: 0, online: 0, down: 0 });
  for (const onu of onus) {
    const key = `${onu.slot}/${onu.port}`;
    const group = groups.get(key) || { total: 0, online: 0, down: 0 };
    group.total++;
    if (onu.run_state === 'online') group.online++;
    if (['offline', 'los', 'power_off'].includes(onu.run_state)) group.down++;
    groups.set(key, group);
  }
  return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }));
}

export function OltPanel({ olt, boards, pons, onus, busy, read, filter }: {
  olt: OltCard; boards: BoardRow[]; pons: PonRow[]; onus: OnuRow[];
  busy: number | 'all' | null; read: () => void; filter: (position: string) => void;
}) {
  const waiting = !olt.last_polled_at;
  const failed = !waiting && (!Number(olt.reachable) || !!olt.last_error);
  const total = Number(olt.onu_total);
  const online = Number(olt.onu_online);
  const ports = portsFor(pons, onus);
  const affected = ports.filter(([, group]) => group.down);
  return (
    <article className="provix-card space-y-4">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${waiting ? 'bg-gray-400' : failed ? 'bg-amber-400' : 'bg-emerald-500'}`} />
          <div className="min-w-0">
            <h3 className="break-words font-semibold">{olt.name}</h3>
            <div className={`mt-1 flex flex-wrap items-center gap-2 text-[13px] ${muted}`}>
              {olt.model || olt.vendor} · {olt.ip_address}
              {failed && <span className={`${pill} ${amber}`}>{!Number(olt.reachable) ? 'Inacessível' : 'Falha na leitura'}</span>}
            </div>
          </div>
        </div>
        <button type="button" className={action} disabled={busy !== null} onClick={read}>{busy === olt.id ? 'Lendo…' : 'Ler'}</button>
      </header>
      {(failed || !Number(olt.snmp_configured)) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
          <AlertTriangle size={18} />
          <p className="min-w-0 flex-1 basis-60 break-words">{olt.last_error || (!Number(olt.snmp_configured) ? 'Comunidade SNMP não configurada.' : 'Não foi possível ler a OLT. Verifique a conectividade e a configuração SNMP.')}</p>
          <Link href={`/rede/olts?editar=${olt.id}`} className={action}>Verificar SNMP</Link>
        </div>
      )}
      {olt.onu_total == null ? (
        <p className={`text-xs ${muted}`}>{waiting ? 'Aguardando a primeira leitura.' : 'Sem inventário de ONUs.'}</p>
      ) : (
        <div>
          {failed && <p className={`mb-2 text-xs ${muted}`}>Último inventário disponível</p>}
          <div className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: total ? `${100 * online / total}%` : '0%' }} />
          </div>
          <div className={`mt-2 flex justify-between text-[13px] ${muted}`}><span>{online} online</span><span>{total} no total</span></div>
        </div>
      )}
      {!!affected.length && <div className="flex flex-wrap gap-2">
        {affected.map(([key, group]) => (
          <button key={key} type="button" className={`${pill} ${amber}`} onClick={() => filter(key)}>{key} · {group.down} off</button>
        ))}
      </div>}
      {!!ports.length && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 xl:gap-3">
          {ports.map(([key, group]) => (
            <button key={key} type="button" onClick={() => filter(key)}
              title={`PON ${key} · ${group.online} de ${group.total} ONUs online`}
              className="rounded-lg border border-[var(--border)] bg-[var(--muted)] p-2.5 text-left hover:border-gray-400">
              <span className={`block text-xs ${muted}`}>PON {key}</span>
              <span className="my-1 block font-semibold">{group.total ? group.online : '—'}</span>
              <span className="block h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                <span className={`block h-full rounded-full ${group.port?.oper_status === 'down' ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: group.total ? `${100 * group.online / group.total}%` : '0%' }} />
              </span>
            </button>
          ))}
        </div>
      )}
      <details className={`text-xs ${muted}`}>
        <summary className="cursor-pointer">Detalhes técnicos · {olt.vendor} · Última leitura {formatWhen(olt.last_polled_at)}</summary>
        <div className="mt-3 flex flex-wrap gap-2">
          {boards.map(board => <span key={board.frame_id + ':' + board.slot} className={`${pill} ${board.oper_status === 'online' ? green : red}`}>
            Slot {board.slot} {board.board_name} · {boardLabels[board.oper_status] || board.oper_status} {roles[board.work_mode]}
          </span>)}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {pons.map(port => {
            const tx = port.tx_dbm == null ? null : Number(port.tx_dbm);
            return <div className="rounded-lg border border-[var(--border)] p-2" key={port.slot + ':' + port.port}>
              PON {port.slot}/{port.port}
              <p className={tx == null ? '' : tx >= 1.5 && tx <= 9 ? 'text-emerald-600 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-300'}>TX {tx == null ? '—' : tx.toFixed(2) + ' dBm'}</p>
              {port.link_status === 'up' ? 'Com link' : port.oper_status === 'down' ? 'GBIC fora' : 'Sem ONU'}
            </div>;
          })}
        </div>
      </details>
    </article>
  );
}
