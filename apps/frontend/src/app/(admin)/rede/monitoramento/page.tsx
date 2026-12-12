'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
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

function formatWhen(value: string | null) {
  if (!value) return '—';
  const hasZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
  const normalized = hasZone ? value : `${value.replace(' ', 'T')}+00:00`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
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

function rxText(value: number | string | null) {
  if (value == null || value === '') return '—';
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toFixed(2)} dBm` : '—';
}

export default function MonitoramentoPage() {
  const [olts, setOlts] = useState<OltCard[]>([]);
  const [alarms, setAlarms] = useState<AlarmRow[]>([]);
  const [counts, setCounts] = useState({ online: 0, los: 0, power_off: 0, offline: 0, total: 0 });
  const [onus, setOnus] = useState<OnuRow[]>([]);
  const [oltId, setOltId] = useState('');
  const [state, setState] = useState('');
  const [loading, setLoading] = useState(true);
  const [pollingId, setPollingId] = useState<number | 'all' | null>(null);
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState<History | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [summary, onuList] = await Promise.all([
        getMonitorSummary(),
        getMonitorOnus({
          olt_id: oltId ? Number(oltId) : undefined,
          state: state || undefined,
        }),
      ]);
      setOlts(Array.isArray(summary.data?.olts) ? summary.data.olts : []);
      setAlarms(Array.isArray(summary.data?.alarms) ? summary.data.alarms : []);
      setCounts(summary.data?.counts || { online: 0, los: 0, power_off: 0, offline: 0, total: 0 });
      setOnus(Array.isArray(onuList.data) ? onuList.data : []);
    } catch (error: any) {
      setNotice(error?.response?.data?.message || 'Nao foi possivel carregar o monitoramento.');
    } finally {
      setLoading(false);
    }
  }, [oltId, state]);

  useEffect(() => {
    load();
  }, [load]);

  const readAll = async () => {
    setPollingId('all');
    setNotice('');
    try {
      const { data } = await pollMonitor();
      setNotice(data?.message || 'Leitura concluida.');
      await load();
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
      await load();
    } catch (error: any) {
      setNotice(error?.response?.data?.message || 'Falha ao ler a OLT.');
    } finally {
      setPollingId(null);
    }
  };

  const openHistory = async (id: number) => {
    setHistoryLoading(true);
    try {
      const { data } = await getMonitorHistory(id);
      setHistory(data);
    } catch (error: any) {
      setNotice(error?.response?.data?.message || 'Falha ao abrir o historico.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const losCount = Number(counts.los || 0) + Number(counts.power_off || 0);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Monitoramento</h1>
          <p className="text-sm text-gray-500 mt-1">
            Leitura SNMP a cada 5 minutos. O alarme abre depois de duas leituras seguidas e fecha do mesmo modo.
          </p>
        </div>
        <button
          type="button"
          onClick={readAll}
          disabled={pollingId !== null}
          className="flex items-center gap-2 px-4 py-2 text-sm bg-[#DC2626] text-white rounded-lg disabled:opacity-50"
        >
          {pollingId === 'all' ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
          Ler agora
        </button>
      </div>

      {notice && (
        <p className="mb-4 text-sm text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2">
          {notice}
        </p>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'OLTs no ar', value: olts.filter((olt) => Number(olt.reachable) === 1).length },
          { label: 'Alarmes abertos', value: alarms.length },
          { label: 'ONUs online', value: Number(counts.online || 0) },
          { label: 'LOS ou sem energia', value: losCount },
        ].map((card) => (
          <div key={card.label} className="provix-card">
            <p className="text-sm text-gray-500">{card.label}</p>
            <p className="text-3xl font-bold text-gray-900 dark:text-gray-100 mt-1">{card.value}</p>
          </div>
        ))}
      </div>

      <section className="provix-card mb-6">
        <h2 className="text-lg font-semibold mb-3">Alarmes</h2>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="animate-spin text-gray-400" /></div>
        ) : alarms.length === 0 ? (
          <p className="text-sm text-gray-500">Nenhum alarme aberto.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="provix-table">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>OLT</th>
                  <th>Tipo</th>
                  <th>Descricao</th>
                </tr>
              </thead>
              <tbody>
                {alarms.map((alarm) => (
                  <tr key={alarm.id}>
                    <td className="text-xs">{formatWhen(alarm.raised_at)}</td>
                    <td>{alarm.olt_name}</td>
                    <td>{ALARM_LABEL[alarm.alarm_type] || alarm.alarm_type}</td>
                    <td>{alarm.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="provix-card mb-6">
        <h2 className="text-lg font-semibold mb-3">OLTs</h2>
        <div className="overflow-x-auto">
          <table className="provix-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Fabricante</th>
                <th>Situacao</th>
                <th>ONUs</th>
                <th>Ultima leitura</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {olts.map((olt) => (
                <tr key={olt.id}>
                  <td>
                    <div className="font-medium">{olt.name}</div>
                    <div className="text-xs text-gray-500 font-mono">{olt.ip_address}</div>
                  </td>
                  <td>{VENDOR_LABEL[olt.vendor] || olt.vendor}</td>
                  <td>
                    <div>{olt.last_polled_at == null ? 'Aguardando' : Number(olt.reachable) === 1 ? 'No ar' : 'Inalcancavel'}</div>
                    {olt.last_error && <div className="text-xs text-gray-500 max-w-xs">{olt.last_error}</div>}
                    {!Number(olt.snmp_configured) && <div className="text-xs text-gray-500">Sem comunidade SNMP</div>}
                  </td>
                  <td>
                    {olt.onu_total == null
                      ? '—'
                      : `${olt.onu_online ?? 0}/${olt.onu_total}`}
                  </td>
                  <td className="text-xs">{formatWhen(olt.last_polled_at)}</td>
                  <td>
                    <button
                      type="button"
                      className="text-sm text-primary hover:underline disabled:opacity-50"
                      disabled={pollingId !== null}
                      onClick={() => readOne(olt.id)}
                    >
                      {pollingId === olt.id ? 'Lendo...' : 'Ler'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="provix-card">
        <div className="flex flex-wrap items-end gap-3 mb-3">
          <h2 className="text-lg font-semibold mr-auto">ONUs</h2>
          <label className="text-sm text-gray-500">
            OLT
            <select
              className="block mt-1 border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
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
              className="block mt-1 border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
              value={state}
              onChange={(event) => setState(event.target.value)}
            >
              <option value="">Todos</option>
              <option value="online">Online</option>
              <option value="los">LOS</option>
              <option value="power_off">Sem energia</option>
              <option value="offline">Offline</option>
            </select>
          </label>
        </div>
        {onus.length === 0 ? (
          <p className="text-sm text-gray-500">{emptyOnuMessage(olts)}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="provix-table">
              <thead>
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
                {onus.map((onu) => (
                  <tr key={onu.id} className="cursor-pointer" onClick={() => openHistory(onu.id)}>
                    <td>{onu.olt_name}</td>
                    <td className="font-mono text-xs">{onu.slot}/{onu.port}:{onu.onu_id}</td>
                    <td>{onu.client_name || onu.name || '—'}</td>
                    <td className="font-mono text-xs">{onu.serial_number || '—'}</td>
                    <td>{STATE_LABEL[onu.run_state] || onu.run_state}</td>
                    <td>{rxText(onu.rx_dbm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(history || historyLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setHistory(null)}>
          <div
            className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-2xl p-6 border border-gray-200 dark:border-gray-800 max-h-[90vh] overflow-y-auto"
            onClick={(event) => event.stopPropagation()}
          >
            {historyLoading || !history ? (
              <div className="flex justify-center py-10"><Loader2 className="animate-spin text-gray-400" /></div>
            ) : (
              <>
                <h2 className="text-lg font-semibold">
                  {history.onu.client_name || history.onu.name || history.onu.serial_number || 'ONU'}
                </h2>
                <p className="text-sm text-gray-500 mb-4">
                  {history.onu.olt_name} · {history.onu.slot}/{history.onu.port}:{history.onu.onu_id} · sinal atual {rxText(history.onu.rx_dbm)}
                </p>
                <h3 className="text-sm font-medium mb-2">Ultimas amostras</h3>
                {history.samples.length === 0 ? (
                  <p className="text-sm text-gray-500 mb-4">Sem amostra de RX nesta ONU.</p>
                ) : (
                  <table className="provix-table mb-4">
                    <thead>
                      <tr><th>Horario</th><th>RX</th></tr>
                    </thead>
                    <tbody>
                      {history.samples.slice(-12).reverse().map((sample) => (
                        <tr key={sample.sampled_at}>
                          <td className="text-xs">{formatWhen(sample.sampled_at)}</td>
                          <td>{rxText(sample.rx_dbm)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <h3 className="text-sm font-medium mb-2">Resumo por hora</h3>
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
                <div className="flex justify-end mt-4">
                  <button type="button" className="px-4 py-2 text-sm border rounded-lg" onClick={() => setHistory(null)}>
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
