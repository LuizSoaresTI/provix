'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Loader2, Radio, RefreshCw, Search, Wifi, WifiOff, Zap } from 'lucide-react';
import {
  getMonitorHistory,
  getMonitorOnus,
  getMonitorSummary,
  pollMonitor,
  pollMonitorOlt,
} from '@/lib/monitor-api';

type OltCard = {
  id: number;
  name: string;
  vendor: string;
  model?: string;
  ip_address: string;
  snmp_configured: number;
  reachable: number | null;
  onu_total: number | null;
  onu_online: number | null;
  last_error: string | null;
  last_polled_at: string | null;
};

type AlarmRow = {
  id: number;
  olt_name: string;
  alarm_type: string;
  message: string;
  raised_at: string | null;
};

type BoardRow = {
  olt_id: number;
  frame_id: number;
  slot: number;
  board_name: string;
  work_mode: string;
  oper_status: string;
};

type PonRow = {
  olt_id: number;
  slot: number;
  port: number;
  link_status: string;
  oper_status: string;
  tx_dbm: number | string | null;
};

type OnuRow = {
  id: number;
  olt_name: string;
  vendor: string;
  slot: number;
  port: number;
  onu_id: number;
  serial_number: string;
  name: string;
  run_state: string;
  rx_dbm: number | string | null;
  client_name: string | null;
  last_polled_at: string | null;
};

type History = {
  onu: OnuRow;
  samples: Array<{ rx_dbm: number | string; sampled_at: string }>;
  hourly: Array<{ hour_start: string; rx_min: number | string; rx_avg: number | string; rx_max: number | string; samples: number }>;
};

const STATE_LABEL: Record<string, string> = {
  online: 'Online',
  los: 'LOS',
  power_off: 'Sem energia',
  offline: 'Offline',
  unknown: 'Sem leitura',
};

const ALARM_LABEL: Record<string, string> = {
  olt_unreachable: 'OLT inalcancavel',
  pon_down: 'Porta PON',
  onu_los: 'LOS',
  onu_power_off: 'Dying gasp',
  onu_offline: 'ONU offline',
};

const VENDOR_LABEL: Record<string, string> = {
  huawei: 'Huawei',
  parks: 'Parks',
  zte: 'ZTE',
  '2flex': '2Flex',
  cdata: 'C-Data',
  hioso: 'HiOSO',
};

const API_STATES = ['online', 'los', 'power_off', 'offline'];

function formatWhen(value: string | null) {
  if (!value) return '—';
  const hasZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
  const normalized = hasZone ? value : `${value.replace(' ', 'T')}+00:00`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function formatClock(value: string | null) {
  if (!value) return '—';
  const hasZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
  const normalized = hasZone ? value : `${value.replace(' ', 'T')}+00:00`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
}

function emptyOnuMessage(olts: OltCard[]) {
  const inventory = olts.filter((olt) =>
    olt.vendor === 'zte' || olt.vendor === 'cdata' || olt.vendor === 'hioso' || olt.vendor === 'huawei',
  );
  if (!inventory.length) {
    return 'Parks e 2Flex mostram se a OLT esta alcancavel. A lista de ONUs e o sinal ficam na consulta do contrato. A leitura de ONUs por SNMP vale para Huawei, ZTE, C-Data e HiOSO.';
  }
  if (inventory.some((olt) => !Number(olt.snmp_configured))) {
    return 'Nenhuma ONU lida por SNMP. Preencha a comunidade na OLT e use Ler agora.';
  }
  return 'A leitura SNMP nao encontrou ONUs. Confira a comunidade e use Ler agora.';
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
  warn: 'text-[#F97316]',
  bad: 'text-[#DC2626]',
  none: 'text-gray-500',
};

const RX_BAR = {
  good: 'bg-green-500',
  warn: 'bg-[#F97316]',
  bad: 'bg-[#DC2626]',
  none: 'bg-gray-600',
};

function txTone(value: number | string | null): 'good' | 'warn' | 'bad' {
  const number = rxNumber(value);
  if (number == null) return 'bad';
  if (number >= 1.5 && number <= 9) return 'good';
  return 'warn';
}

const BOARD_LABEL: Record<string, string> = {
  online: 'No ar',
  fault: 'Falha',
  offline: 'Fora',
  other: 'Outro',
};

const ROLE_LABEL: Record<string, string> = {
  principal: 'ativa',
  reserva: 'reserva',
};

function rxWidth(value: number | string | null) {
  const number = rxNumber(value);
  if (number == null) return 0;
  const width = ((number + 40) / 32) * 100;
  return Math.max(6, Math.min(100, width));
}

function stateClass(state: string) {
  if (state === 'online') return 'bg-green-500/15 text-green-500';
  if (state === 'los' || state === 'offline') return 'bg-[#DC2626]/15 text-[#DC2626]';
  if (state === 'power_off') return 'bg-[#F97316]/15 text-[#F97316]';
  return 'bg-gray-500/15 text-gray-400';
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
        <polyline fill="none" stroke="#F97316" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" points={coords.join(' ')} />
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
        getMonitorOnus({
          olt_id: oltId ? Number(oltId) : undefined,
          state: API_STATES.includes(state) ? state : undefined,
        }),
      ]);
      setOlts(Array.isArray(summary.data?.olts) ? summary.data.olts : []);
      setAlarms(Array.isArray(summary.data?.alarms) ? summary.data.alarms : []);
      setCounts(summary.data?.counts || { online: 0, los: 0, power_off: 0, offline: 0, total: 0 });
      setBoards(Array.isArray(summary.data?.boards) ? summary.data.boards : []);
      setPons(Array.isArray(summary.data?.pons) ? summary.data.pons : []);
      setOnus(Array.isArray(onuList.data) ? onuList.data : []);
    } catch (error: any) {
      if (!silent) setNotice(error?.response?.data?.message || 'Nao foi possivel carregar o monitoramento.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [oltId, state]);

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
      setNotice(data?.message || 'Leitura concluida.');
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
      setNotice(data?.message || 'Leitura concluida.');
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
      setNotice(error?.response?.data?.message || 'Falha ao abrir o historico.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const visibleOnus = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return onus.filter((onu) => {
      if (state === 'atencao' && onu.run_state !== 'los' && onu.run_state !== 'power_off') return false;
      if (!needle) return true;
      const haystack = `${onu.client_name || ''} ${onu.name || ''} ${onu.serial_number || ''} ${onu.olt_name} ${onu.slot}/${onu.port}:${onu.onu_id}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [onus, query, state]);

  const oltsUp = olts.filter((olt) => Number(olt.reachable) === 1).length;
  const losCount = Number(counts.los || 0) + Number(counts.power_off || 0);
  const lastRead = olts
    .map((olt) => olt.last_polled_at)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1) || null;

  const toggleState = (next: string) => setState((current) => (current === next ? '' : next));

  const statCards = [
    {
      key: '',
      label: 'OLTs no ar',
      value: `${oltsUp}/${olts.length || 0}`,
      hint: 'Alcance',
      icon: Radio,
      tone: 'text-green-500',
      active: false,
    },
    {
      key: 'online',
      label: 'ONUs online',
      value: Number(counts.online || 0),
      hint: 'Clique para filtrar',
      icon: Wifi,
      tone: 'text-green-500',
      active: state === 'online',
    },
    {
      key: 'offline',
      label: 'ONUs offline',
      value: Number(counts.offline || 0),
      hint: 'Clique para filtrar',
      icon: WifiOff,
      tone: 'text-[#DC2626]',
      active: state === 'offline',
    },
    {
      key: 'atencao',
      label: 'LOS ou sem energia',
      value: losCount,
      hint: 'Clique para filtrar',
      icon: Zap,
      tone: 'text-[#F97316]',
      active: state === 'atencao',
    },
    {
      key: 'alarmes',
      label: 'Alarmes abertos',
      value: alarms.length,
      hint: alarms.length ? 'Exige atencao' : 'Tudo quieto',
      icon: AlertTriangle,
      tone: alarms.length ? 'text-[#DC2626]' : 'text-gray-400',
      active: false,
    },
  ];

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Activity size={18} className="text-[#F97316]" />
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Monitoramento</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-green-500/15 px-2 py-0.5 text-[11px] font-medium text-green-500">
              <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
              ao vivo
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-500">
            Ultima leitura {formatClock(lastRead)}. A tela atualiza a cada minuto e a OLT e lida a cada 5 minutos.
          </p>
        </div>
        <button
          type="button"
          onClick={readAll}
          disabled={pollingId !== null}
          className="flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {pollingId === 'all' ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
          Ler agora
        </button>
      </div>

      {notice && (
        <p className="mb-4 rounded-lg border border-gray-200 bg-gray-100 px-3 py-2 text-sm text-gray-700 dark:border-gray-800 dark:bg-[#111111] dark:text-gray-300">
          {notice}
        </p>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {statCards.map((card) => {
          const Icon = card.icon;
          const clickable = card.key === 'online' || card.key === 'offline' || card.key === 'atencao';
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => clickable && toggleState(card.key)}
              className={`provix-card text-left ${clickable ? 'cursor-pointer' : 'cursor-default'} ${card.active ? 'ring-1 ring-[#F97316]' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-gray-500">{card.label}</p>
                <Icon size={16} className={card.tone} />
              </div>
              <p className={`mt-2 text-3xl font-bold ${card.tone}`}>{card.value}</p>
              <p className="mt-1 text-[11px] text-gray-500">{card.hint}</p>
            </button>
          );
        })}
      </div>

      <section className="mb-6">
        <h2 className="mb-3 text-lg font-semibold">OLTs</h2>
        <div className="grid gap-3">
          {olts.map((olt) => {
            const up = olt.last_polled_at != null && Number(olt.reachable) === 1;
            const waiting = olt.last_polled_at == null;
            const total = olt.onu_total == null ? null : Number(olt.onu_total);
            const online = Number(olt.onu_online ?? 0);
            const percent = total ? Math.round((online / total) * 100) : 0;
            const oltBoards = boards.filter((board) => Number(board.olt_id) === Number(olt.id));
            const oltPons = pons
              .filter((pon) => Number(pon.olt_id) === Number(olt.id))
              .sort((a, b) => a.slot - b.slot || a.port - b.port);
            return (
              <article key={olt.id} className="provix-card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${waiting ? 'bg-gray-500' : up ? 'bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.85)]' : 'bg-[#DC2626]'}`} />
                      <h3 className="font-semibold">{olt.name}</h3>
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      {VENDOR_LABEL[olt.vendor] || olt.vendor} · <span className="font-mono">{olt.ip_address}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm hover:border-[#F97316] disabled:opacity-50 dark:border-gray-700"
                    disabled={pollingId !== null}
                    onClick={() => readOne(olt.id)}
                  >
                    {pollingId === olt.id ? 'Lendo...' : 'Ler'}
                  </button>
                </div>
                <div className="mt-4">
                  {total == null ? (
                    <p className="text-sm text-gray-500">
                      {waiting ? 'Aguardando a primeira leitura.' : up ? 'No ar, sem inventario de ONU.' : 'Inalcancavel.'}
                      {!Number(olt.snmp_configured) && ' Sem comunidade SNMP.'}
                    </p>
                  ) : (
                    <>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="text-green-500">{online} online</span>
                        <span className="text-gray-500">{online}/{total} · {percent}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
                        <div className="h-full rounded-full bg-green-500" style={{ width: `${percent}%` }} />
                      </div>
                    </>
                  )}
                  {oltBoards.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {oltBoards.map((board) => (
                        <span
                          key={`${board.frame_id}-${board.slot}`}
                          className={`rounded-full px-2 py-1 text-xs ${board.oper_status === 'online' ? 'bg-green-500/15 text-green-500' : 'bg-[#DC2626]/15 text-[#DC2626]'}`}
                        >
                          Slot {board.slot} {board.board_name} · {BOARD_LABEL[board.oper_status] || board.oper_status}
                          {ROLE_LABEL[board.work_mode] ? ` · ${ROLE_LABEL[board.work_mode]}` : ''}
                        </span>
                      ))}
                    </div>
                  )}
                  {oltPons.length > 0 && (
                    <div className="mt-3">
                      <p className="mb-2 text-xs text-gray-500">Sinal saindo do GBIC de cada PON</p>
                      <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                        {oltPons.map((pon) => {
                          const tone = txTone(pon.tx_dbm);
                          const active = pon.link_status === 'up';
                          return (
                            <div
                              key={`${pon.slot}-${pon.port}`}
                              className={`rounded-lg border px-2 py-1.5 ${active ? 'border-green-500/50' : pon.oper_status === 'down' ? 'border-[#DC2626]/50' : 'border-gray-700'}`}
                            >
                              <div className="text-[11px] text-gray-500">0/{pon.slot}/{pon.port}</div>
                              <div className={`text-sm font-semibold ${RX_CLASS[tone]}`}>
                                {rxNumber(pon.tx_dbm) == null ? '—' : `${rxNumber(pon.tx_dbm)!.toFixed(2)}`}
                              </div>
                              <div className="text-[10px] text-gray-500">{active ? 'Com link' : pon.oper_status === 'down' ? 'GBIC fora' : 'Sem ONU'}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {olt.last_error && <p className="mt-2 text-xs text-[#DC2626]">{olt.last_error}</p>}
                  <p className="mt-2 text-[11px] text-gray-500">Ultima leitura {formatWhen(olt.last_polled_at)}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="provix-card mb-6">
        <h2 className="mb-3 text-lg font-semibold">Alarmes</h2>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="animate-spin text-gray-400" /></div>
        ) : alarms.length === 0 ? (
          <p className="text-sm text-green-500">Nenhum alarme aberto.</p>
        ) : (
          <div className="space-y-2">
            {alarms.map((alarm) => (
              <div key={alarm.id} className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/10 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                  <span className="font-medium text-[#DC2626]">{ALARM_LABEL[alarm.alarm_type] || alarm.alarm_type}</span>
                  <span>{alarm.olt_name}</span>
                  <span>{formatWhen(alarm.raised_at)}</span>
                </div>
                <p className="mt-1 text-sm">{alarm.message}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="provix-card">
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            <h2 className="text-lg font-semibold">ONUs</h2>
            <p className="text-xs text-gray-500">{visibleOnus.length} na tela · clique na linha para ver o sinal</p>
          </div>
          <label className="text-sm text-gray-500">
            Busca
            <span className="relative mt-1 block">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cliente, serial ou posicao"
                className="w-56 rounded-lg border py-2 pl-8 pr-3 dark:border-gray-700 dark:bg-[#0a0a0a]"
              />
            </span>
          </label>
          <label className="text-sm text-gray-500">
            OLT
            <select
              className="mt-1 block rounded-lg border px-3 py-2 dark:border-gray-700 dark:bg-[#0a0a0a]"
              value={oltId}
              onChange={(event) => setOltId(event.target.value)}
            >
              <option value="">Todas</option>
              {olts.map((olt) => (
                <option key={olt.id} value={olt.id}>{olt.name}</option>
              ))}
            </select>
          </label>
          <label className="text-sm text-gray-500">
            Estado
            <select
              className="mt-1 block rounded-lg border px-3 py-2 dark:border-gray-700 dark:bg-[#0a0a0a]"
              value={state}
              onChange={(event) => setState(event.target.value)}
            >
              <option value="">Todos</option>
              <option value="online">Online</option>
              <option value="los">LOS</option>
              <option value="power_off">Sem energia</option>
              <option value="offline">Offline</option>
              <option value="atencao">LOS ou sem energia</option>
            </select>
          </label>
        </div>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="animate-spin text-gray-400" /></div>
        ) : visibleOnus.length === 0 ? (
          <p className="text-sm text-gray-500">{onus.length === 0 ? emptyOnuMessage(olts) : 'Nenhuma ONU com esse filtro.'}</p>
        ) : (
          <div className="max-h-[640px] overflow-auto">
            <table className="provix-table">
              <thead className="sticky top-0 bg-white dark:bg-[#111111]">
                <tr>
                  <th>OLT</th>
                  <th>Posicao</th>
                  <th>Cliente</th>
                  <th>Serial</th>
                  <th>Estado</th>
                  <th>RX</th>
                </tr>
              </thead>
              <tbody>
                {visibleOnus.map((onu) => {
                  const tone = rxTone(onu.rx_dbm);
                  return (
                    <tr key={onu.id} className="cursor-pointer" onClick={() => openHistory(onu.id)}>
                      <td>{onu.olt_name}</td>
                      <td className="font-mono text-xs">{onu.slot}/{onu.port}:{onu.onu_id}</td>
                      <td>{onu.client_name || onu.name || '—'}</td>
                      <td className="font-mono text-xs">{onu.serial_number || '—'}</td>
                      <td>
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${stateClass(onu.run_state)}`}>
                          {STATE_LABEL[onu.run_state] || onu.run_state}
                        </span>
                      </td>
                      <td className="min-w-[140px]">
                        <div className={`text-sm font-medium ${RX_CLASS[tone]}`}>{rxText(onu.rx_dbm)}</div>
                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
                          <div className={`h-full rounded-full ${RX_BAR[tone]}`} style={{ width: `${rxWidth(onu.rx_dbm)}%` }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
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
                <h3 className="mb-2 text-sm font-medium">Ultimas amostras</h3>
                {history.samples.length === 0 ? (
                  <p className="mb-4 text-sm text-gray-500">Sem amostra de RX nesta ONU.</p>
                ) : (
                  <table className="provix-table mb-4">
                    <thead>
                      <tr><th>Horario</th><th>RX</th></tr>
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
                      <tr><th>Hora</th><th>Min</th><th>Media</th><th>Max</th></tr>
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
