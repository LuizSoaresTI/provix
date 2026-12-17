'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, RefreshCw } from 'lucide-react';
import {
  getMonitorHistory,
  getMonitorOnus,
  getMonitorSummary,
  pollMonitor,
  pollMonitorOlt,
} from '@/lib/monitor-api';

import type { OltCard, AlarmRow, BoardRow, PonRow, OnuRow, History } from './monitor-types';
import { Alarms, OltPanel, SearchBox, muted, pill, green, amber, red, action, field, panelHeader, panelFooter, selected, formatWhen } from './MonitorPanels';

const STATE_LABEL: Record<string, string> = {
  online: 'Online',
  los: 'LOS',
  power_off: 'Sem energia',
  offline: 'Offline',
  unknown: 'Sem leitura',
};

function emptyOnuMessage(olts: OltCard[]) {
  const inventory = olts.filter((olt) =>
    olt.vendor === 'zte' || olt.vendor === 'cdata' || olt.vendor === 'hioso' || olt.vendor === 'huawei',
  );
  if (!inventory.length) {
    return 'Parks e 2Flex mostram se a OLT está acessível. A lista de ONUs e o sinal ficam na consulta do contrato. A leitura de ONUs por SNMP vale para Huawei, ZTE, C-Data e HiOSO.';
  }
  if (inventory.some((olt) => !Number(olt.snmp_configured))) {
    return 'Nenhuma ONU lida por SNMP. Preencha a comunidade na OLT e use Ler agora.';
  }
  return 'A leitura SNMP não encontrou ONUs. Confira a comunidade e use Ler agora.';
}

function rxNumber(value: number | string | null | undefined): number | null {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function rxText(value: number | string | null) {
  const number = rxNumber(value);
  return number == null ? '—' : `${number.toFixed(2)} dBm`;
}

function rxTone(value: number | string | null): 'good' | 'warn' | 'bad' | 'none' {
  const number = rxNumber(value);
  if (number == null) return 'none';
  if (number >= -24) return 'good';
  if (number >= -27) return 'warn';
  return 'bad';
}

const RX_CLASS = {
  good: 'text-green-500',
  warn: 'text-amber-600',
  bad: 'text-[#DC2626]',
  none: 'text-gray-500',
};

const RX_BAR = {
  good: 'bg-emerald-500',
  warn: 'bg-amber-400',
  bad: 'bg-[#DC2626]',
  none: 'bg-gray-600',
};

function rxWidth(value: number | string | null) {
  const number = rxNumber(value);
  if (number == null) return 0;
  const width = ((number + 40) / 32) * 100;
  return Math.max(6, Math.min(100, width));
}

function stateClass(state: string) {
  if (state === 'online') return green;
  if (state === 'los' || state === 'offline') return red;
  if (state === 'power_off') return amber;
  return 'bg-gray-500/15 text-gray-500';
}

function Sparkline({ samples }: { samples: Array<{ rx_dbm: number | string; sampled_at: string }> }) {
  const points = samples
    .map((sample) => rxNumber(sample.rx_dbm))
    .filter((value): value is number => value != null);
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const width = 560;
  const height = 112;
  const coords = points.map((value, index) => {
    const x = (index / (points.length - 1)) * width;
    const y = height - 10 - ((value - min) / span) * (height - 20);
    return `${x},${y}`;
  });
  return (
    <div className="mb-4 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#0a0a0a] p-3">
      <div className="mb-2 flex justify-between text-xs text-gray-500">
        <span>Sinal mais forte {max.toFixed(2)} dBm</span>
        <span>Mais fraco {min.toFixed(2)} dBm</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-28 w-full">
        <polyline fill="none" stroke="var(--primary-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" points={coords.join(' ')} />
      </svg>
    </div>
  );
}

export default function MonitoramentoPage() {
  const [olts, setOlts] = useState<OltCard[]>([]);
  const [alarms, setAlarms] = useState<AlarmRow[]>([]);
  const [counts, setCounts] = useState({ online: 0, los: 0, power_off: 0, offline: 0, total: 0 });
  const [boards, setBoards] = useState<BoardRow[]>([]);
  const [pons, setPons] = useState<PonRow[]>([]);
  const [onus, setOnus] = useState<OnuRow[]>([]);
  const [oltId, setOltId] = useState('');
  const [state, setState] = useState('');
  const [query, setQuery] = useState('');
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [pollingId, setPollingId] = useState<number | 'all' | null>(null);
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState<History | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [summary, onuList] = await Promise.all([
        getMonitorSummary(),
        getMonitorOnus(),
      ]);
      setHasSnapshot(true);
      setLoadError('');
      setOlts(Array.isArray(summary.data?.olts) ? summary.data.olts : []);
      setAlarms(Array.isArray(summary.data?.alarms) ? summary.data.alarms : []);
      setCounts(summary.data?.counts || { online: 0, los: 0, power_off: 0, offline: 0, total: 0 });
      setBoards(Array.isArray(summary.data?.boards) ? summary.data.boards : []);
      setPons(Array.isArray(summary.data?.pons) ? summary.data.pons : []);
      setOnus(Array.isArray(onuList.data) ? onuList.data : []);
    } catch (error: any) {
      setLoadError(error?.response?.data?.message || 'Não foi possível carregar o monitoramento.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => load(true), 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  const readAll = async () => {
    setPollingId('all');
    setNotice('');
    try {
      const { data } = await pollMonitor();
      setNotice(data?.message || 'Leitura concluída.');
      await load(true);
    } catch (error: any) {
      setNotice(error?.response?.data?.message || 'Falha ao ler as OLTs.');
    } finally {
      setPollingId(null);
    }
  };

  const readOne = async (id: number) => {
    setPollingId(id);
    setNotice('');
    try {
      const { data } = await pollMonitorOlt(id);
      setNotice(data?.message || 'Leitura concluída.');
      await load(true);
    } catch (error: any) {
      setNotice(error?.response?.data?.message || 'Falha ao ler a OLT.');
    } finally {
      setPollingId(null);
    }
  };

  const openHistory = async (id: number) => {
    setHistoryLoading(true);
    setHistory(null);
    try {
      const { data } = await getMonitorHistory(id);
      setHistory(data);
    } catch (error: any) {
      setNotice(error?.response?.data?.message || 'Falha ao abrir o histórico.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const [page, setPage] = useState(1);
  const [position, setPosition] = useState('');
  const [remote, setRemote] = useState<OnuRow[] | null>(null);
  const [remoteError, setRemoteError] = useState(false);
  const limited = onus.length >= 2000;
  const remoteState = state === 'atencao' ? '' : state;
  const remoteFilter = limited && !!(oltId || remoteState);
  useEffect(() => {
    let active = true;
    setRemote(null);
    setRemoteError(false);
    if (remoteFilter) {
      getMonitorOnus({ olt_id: Number(oltId) || undefined, state: remoteState || undefined })
        .then(({ data }) => { if (active) setRemote(data); })
        .catch(() => { if (active) setRemoteError(true); });
    }
    return () => { active = false; };
  }, [remoteFilter, remoteState, oltId, onus]);

  const visibleOnus = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (remoteFilter ? remote ?? [] : onus).filter(onu => {
      if (oltId && String(onu.olt_id) !== oltId) return false;
      if (state === 'atencao' ? !['los', 'power_off'].includes(onu.run_state) : state && onu.run_state !== state) return false;
      const pon = `${onu.slot}/${onu.port}`;
      if (position && pon !== position) return false;
      return !needle || [onu.client_name, onu.name, onu.serial_number, onu.olt_name, pon + ':' + onu.onu_id, pon + '/' + onu.onu_id]
        .join(' ').toLowerCase().includes(needle);
    });
  }, [onus, query, state, oltId, position, remote, remoteFilter]);

  const oltsUp = olts.filter(olt => Number(olt.reachable) === 1).length;
  const losCount = Number(counts.los || 0) + Number(counts.power_off || 0);
  const lastRead = olts.map(olt => olt.last_polled_at).filter((v): v is string => !!v).sort().at(-1);
  const online = Number(counts.online || 0);
  const total = Number(counts.total || 0);
  const ratio = total ? online / total : 0;
  const live = !loadError && lastRead && Date.now() - Date.parse(lastRead) < 10 * 60 * 1000;
  const pages = Math.max(1, Math.ceil(visibleOnus.length / 6));
  const currentPage = Math.min(page, pages);
  const first = (currentPage - 1) * 6;
  const slice = visibleOnus.slice(first, first + 6);
  const start = Math.max(1, Math.min(currentPage - 1, pages - 2));
  const stats = [
    { label: 'OLTs online', value: `${oltsUp}/${olts.length}`, hint: olts.length ? Math.round(oltsUp * 100 / olts.length) + '%' : 'Sem OLTs', tone: oltsUp === olts.length && olts.length ? green : amber, target: 'olts' },
    { label: 'ONUs offline', value: Number(counts.offline || 0), hint: 'Desconectadas', filter: 'offline' },
    { label: 'LOS / Energia', value: losCount, hint: losCount ? `${Number(counts.los)} LOS · ${Number(counts.power_off)} energia` : 'Normal', tone: losCount ? amber : green, filter: 'atencao' },
    { label: 'Alarmes ativos', value: alarms.length === 200 ? '200+' : alarms.length, hint: 'Em aberto', target: 'alarmes' },
  ];

  function selectState(next: string) {
    setState(next);
    setPage(1);
  }

  if (loading) return <Loader2 aria-label="Carregando monitoramento" className="mx-auto my-16 animate-spin" />;

  if (loadError && !hasSnapshot) {
    return (
      <div className="provix-card flex flex-wrap items-center justify-between gap-3">
        <p role="alert">{loadError}</p>
        <button type="button" className={action} onClick={() => load()}>Tentar novamente</button>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-4 text-sm text-[var(--foreground)]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className={muted}>Rede /</span><h1 className="font-semibold">Monitoramento</h1>
            <span className={`${pill} ${live ? green : amber}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />
              {live ? 'Ao vivo' : loadError ? 'Falha ao atualizar' : lastRead ? 'Leitura antiga' : 'Sem leitura'}
            </span>
          </div>
          <p className={`mt-1 ${muted}`}>Última leitura {lastRead ? (live ? formatWhen(lastRead).split(' ').at(-1) : formatWhen(lastRead)) : '—'} · A leitura de OLTs e ONUs é feita a cada 5 minutos.</p>
        </div>
        <button type="button" disabled={pollingId !== null} onClick={readAll} className="btn-primary !rounded-lg disabled:opacity-50">
          Ler agora {pollingId === 'all' ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
        </button>
      </header>
      {notice && <p role="status" className="rounded-lg bg-[var(--muted)] p-3">{notice}</p>}
      {loadError && <p role="alert" className={`rounded-lg p-3 ${amber}`}>{loadError} <button className="underline" onClick={() => load()}>Tentar novamente</button></p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-[2fr_repeat(4,minmax(0,1fr))] xl:gap-4">
        <button type="button" aria-pressed={state === 'online'} onClick={() => selectState(state === 'online' ? '' : 'online')}
          className="col-span-2 flex min-w-0 items-center justify-center gap-5 rounded-[18px] border border-transparent bg-[#141519] p-4 text-left text-white shadow-sm aria-pressed:ring-2 aria-pressed:ring-emerald-500 md:col-span-4 xl:col-span-1 xl:justify-start 2xl:gap-6 2xl:p-6 dark:border-white/15 dark:bg-[#202329]">
          <span className="aspect-square w-[44%] max-w-32 shrink-0 rounded-full p-2 2xl:p-2.5" style={{ background: `conic-gradient(#19b887 ${ratio * 100}%, #343841 0)` }}>
            <span className="flex h-full flex-col items-center justify-center rounded-full bg-[#141519] dark:bg-[#202329]">
              <strong className="text-xl font-semibold tracking-tight 2xl:text-2xl">{total ? ratio.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 }) : '—'}</strong>
              <span className="text-[11px] text-gray-400">online</span>
            </span>
          </span>
          <span className="text-xs text-gray-300">ONUs ONLINE
            <strong className="mb-2 mt-3 block text-3xl tracking-tight text-white 2xl:text-4xl">{online}</strong>de {total} ONUs
          </span>
        </button>
        {stats.map(card => (
          <button key={card.label} type="button"
            aria-pressed={card.filter ? card.filter === state : undefined}
            onClick={() => card.filter ? selectState(card.filter === state ? '' : card.filter) : document.getElementById(card.target!)?.scrollIntoView({ block: 'start' })}
            className="provix-card flex min-w-0 flex-col items-start justify-center gap-2 !rounded-2xl !p-4 text-left hover:border-gray-400 aria-pressed:ring-1 aria-pressed:ring-gray-400 2xl:!p-6">
            <span className={`text-xs font-medium ${muted}`}>{card.label}</span>
            <strong className="mt-3 text-3xl tracking-tight 2xl:text-4xl">{card.value}</strong>
            <span className={card.tone ? `${pill} ${card.tone}` : `flex min-h-6 items-center gap-1.5 text-xs ${muted}`}>
              {!card.tone && <span className={`h-2 w-2 shrink-0 rounded-full ${card.value ? 'bg-red-500' : 'bg-emerald-500'}`} />}{card.hint}
            </span>
          </button>
        ))}
      </div>

      <section id="olts" className="scroll-mt-4 space-y-3">
        <h2 className="text-base font-semibold">OLTs</h2>
        {!olts.length && <p className={muted}>Nenhuma OLT disponível.</p>}
        {limited && <p className={muted}>A consulta retorna até 2.000 ONUs. Os totais por porta podem estar incompletos. Filtre por OLT na tabela para refinar a consulta.</p>}
        {olts.map(olt => (
          <OltPanel key={olt.id} olt={olt} busy={pollingId} read={() => readOne(olt.id)}
            boards={boards.filter(board => Number(board.olt_id) === Number(olt.id))}
            pons={pons.filter(pon => Number(pon.olt_id) === Number(olt.id))}
            onus={onus.filter(onu => Number(onu.olt_id) === Number(olt.id))}
            filter={pon => {
              setPosition(pon);
              setOltId(String(olt.id));
              setQuery('');
              selectState('');
              document.getElementById('onus')?.scrollIntoView({ block: 'start' });
            }}
          />
        ))}
      </section>

      <Alarms alarms={alarms} onus={onus} history={openHistory} />

      <section className="provix-table-wrap scroll-mt-4" id="onus">
        <div className={panelHeader}>
          <h2 className="mr-auto flex items-center gap-2 text-base font-semibold">ONUs
            <span className={`${pill} bg-[var(--muted)]`}>{total} registradas</span>
          </h2>
          {position && <button className={action} type="button" onClick={() => { setPosition(''); setPage(1); }}>PON {position} ×</button>}
          <SearchBox label="Cliente, serial ou acesso" value={query} change={value => { setQuery(value); setPage(1); }} />
          <select className={`${field} sm:max-w-52`} aria-label="OLT" value={oltId} onChange={event => { setOltId(event.target.value); setPosition(''); setPage(1); }}>
            <option value="">OLT: Todas</option>
            {olts.map(olt => <option key={olt.id} value={olt.id}>{olt.name}</option>)}
          </select>
          <select className={field} aria-label="Estado" value={state} onChange={event => selectState(event.target.value)}>
            <option value="">Estado: Todos</option>
            {Object.entries(STATE_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            <option value="atencao">LOS ou sem energia</option>
          </select>
        </div>
        {remoteError ? <p role="alert" className="p-5">Não foi possível filtrar as ONUs.</p> : remoteFilter && !remote ? (
          <Loader2 className="mx-auto my-8 animate-spin" />
        ) : !slice.length ? (
          <p className={`p-6 ${muted}`}>{onus.length ? 'Nenhuma ONU com esse filtro.' : emptyOnuMessage(olts)}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="provix-table whitespace-nowrap [&_td:first-child]:pl-6 [&_th:first-child]:pl-6 [&_td]:text-[13px]">
              <thead className="bg-[var(--muted)]">
                <tr><th>OLT</th><th>PON/ONU</th><th>Cliente</th><th>Serial</th><th>Estado</th><th>Sinal RX</th></tr>
              </thead>
              <tbody>
                {slice.map(onu => (
                  <tr key={onu.id} className="cursor-pointer" onClick={() => openHistory(onu.id)}>
                    <td>{onu.olt_name}</td>
                    <td><button type="button" title="Ver histórico de sinal" className="hover:underline">{onu.slot}/{onu.port}/{onu.onu_id}</button></td>
                    <td>{onu.client_name || onu.name || '—'}</td>
                    <td>{onu.serial_number || '—'}</td>
                    <td><span className={`${pill} ${stateClass(onu.run_state)}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{STATE_LABEL[onu.run_state] || onu.run_state}</span></td>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="min-w-[76px] tabular-nums">{rxText(onu.rx_dbm)}</span>
                        <span className="h-2 w-24 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                          <span className={`block h-full ${RX_BAR[rxTone(onu.rx_dbm)]}`} style={{ width: `${rxWidth(onu.rx_dbm)}%` }} />
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <footer className={panelFooter}>
          <span className={muted}>Exibindo {slice.length ? first + 1 + '–' : ''}{first + slice.length} de {visibleOnus.length} ONUs</span>
          {pages > 1 && <nav className="flex items-center gap-1.5" aria-label="Páginas de ONUs">
            <button type="button" aria-label="Anterior" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className={action}><ChevronLeft size={15} /></button>
            {start > 1 && <button aria-label="Primeira página" onClick={() => setPage(1)}>…</button>}
            {Array.from({ length: Math.min(3, pages) }, (_, i) => start + i).map(number => (
              <button key={number} type="button" aria-current={number === currentPage ? 'page' : undefined} onClick={() => setPage(number)}
                className={`h-8 w-8 rounded-lg border border-[var(--border)] ${number === currentPage ? selected : 'bg-[var(--card)]'}`}>{number}</button>
            ))}
            {start + 2 < pages && <button aria-label="Última página" onClick={() => setPage(pages)}>…</button>}
            <button type="button" aria-label="Próxima" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)} className={action}><ChevronRight size={15} /></button>
          </nav>}
        </footer>
      </section>

      {(history || historyLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setHistory(null)}>
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-[#111111]"
            onClick={(event) => event.stopPropagation()}
          >
            {historyLoading || !history ? (
              <div className="flex justify-center py-10"><Loader2 className="animate-spin text-gray-400" /></div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {history.onu.client_name || history.onu.name || history.onu.serial_number || 'ONU'}
                    </h2>
                    <p className="text-sm text-gray-500">
                      {history.onu.olt_name} · {history.onu.slot}/{history.onu.port}:{history.onu.onu_id}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className={`text-2xl font-bold ${RX_CLASS[rxTone(history.onu.rx_dbm)]}`}>{rxText(history.onu.rx_dbm)}</div>
                    <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${stateClass(history.onu.run_state)}`}>
                      {STATE_LABEL[history.onu.run_state] || history.onu.run_state}
                    </span>
                  </div>
                </div>
                <div className="mt-4">
                  <Sparkline samples={history.samples} />
                </div>
                <h3 className="mb-2 text-sm font-medium">Últimas amostras</h3>
                {history.samples.length === 0 ? (
                  <p className="mb-4 text-sm text-gray-500">Sem amostra de RX nesta ONU.</p>
                ) : (
                  <table className="provix-table mb-4">
                    <thead>
                      <tr><th>Horário</th><th>RX</th></tr>
                    </thead>
                    <tbody>
                      {history.samples.slice(-12).reverse().map((sample) => (
                        <tr key={sample.sampled_at}>
                          <td className="text-xs">{formatWhen(sample.sampled_at)}</td>
                          <td className={RX_CLASS[rxTone(sample.rx_dbm)]}>{rxText(sample.rx_dbm)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <h3 className="mb-2 text-sm font-medium">Resumo por hora</h3>
                {history.hourly.length === 0 ? (
                  <p className="text-sm text-gray-500">O resumo por hora aparece depois da primeira amostra.</p>
                ) : (
                  <table className="provix-table">
                    <thead>
                      <tr><th>Hora</th><th>Min</th><th>Média</th><th>Max</th></tr>
                    </thead>
                    <tbody>
                      {history.hourly.slice(-12).reverse().map((hour) => (
                        <tr key={hour.hour_start}>
                          <td className="text-xs">{formatWhen(hour.hour_start)}</td>
                          <td>{rxText(hour.rx_min)}</td>
                          <td>{rxText(hour.rx_avg)}</td>
                          <td>{rxText(hour.rx_max)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="mt-4 flex justify-end">
                  <button type="button" className="rounded-lg border px-4 py-2 text-sm" onClick={() => setHistory(null)}>
                    Fechar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
