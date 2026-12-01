'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Loader2, Power, Radio, RefreshCw } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import api from '@/lib/api';

type WifiNetwork = {
  band: '2.4' | '5' | 'unknown';
  ssid: string;
  password: string | null;
  enabled: boolean | null;
};

type ConnectedDevice = {
  name: string;
  ip: string | null;
  mac: string | null;
  connection: string;
  device_type: string;
};

type WifiRadio = {
  band: '2.4' | '5';
  ssid: string;
  channel: number | null;
  channels: number[];
  auto: boolean;
};

type CpeLink = {
  pppoe_ip?: string | null;
  pppoe_login?: string | null;
  pppoe_password?: string | null;
  dns?: string | null;
  mac?: string | null;
  nat?: 'ativo' | 'desativado' | null;
  optical_rx_dbm?: number | null;
  optical_tx_dbm?: number | null;
  vlan?: string | null;
};

type Tr069Status = {
  configured: boolean;
  found: boolean;
  message?: string;
  manufacturer?: string | null;
  model?: string | null;
  serial_number?: string | null;
  last_inform?: string | null;
  online?: boolean;
  show_password?: boolean;
  link?: CpeLink | null;
  networks: WifiNetwork[];
  devices?: ConnectedDevice[];
  radios?: WifiRadio[];
};

const bandLabel: Record<WifiNetwork['band'], string> = {
  '2.4': '2,4 GHz',
  '5': '5 GHz',
  unknown: 'Wi-Fi',
};

function storedPassword(networks: WifiNetwork[]) {
  const primary = preferredNetwork(networks);
  const value = primary?.password?.trim();
  if (value) return value;
  return networks.find((network) => network.password?.trim())?.password?.trim() || '';
}

function preferredNetwork(networks: WifiNetwork[]) {
  const usable = (network: WifiNetwork) =>
    network.enabled !== false
    && !/guest|visita/i.test(network.ssid)
    && !/^(2g|5g|2\.4g|5ghz)$/i.test(network.ssid.trim());
  return networks.find((network) => network.band === '2.4' && usable(network))
    || networks.find((network) => usable(network))
    || networks.find((network) => network.band === '2.4')
    || networks[0];
}

function formatDbm(value?: number | null) {
  if (value == null || Number.isNaN(value)) return null;
  return `${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} dBm`;
}

function formatOptical(link?: CpeLink | null) {
  const rx = formatDbm(link?.optical_rx_dbm);
  const tx = formatDbm(link?.optical_tx_dbm);
  if (!rx && !tx) return '—';
  return [rx ? `Recepção ${rx}` : '', tx ? `Transmissão ${tx}` : ''].filter(Boolean).join(' · ');
}

function formatNat(value?: CpeLink['nat']) {
  if (value === 'ativo') return 'Ativo';
  if (value === 'desativado') return 'Desativado';
  return '—';
}

function formatInform(value?: string | null) {
  if (!value) return 'Sem contato registrado';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Sem contato registrado';
  return date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

export default function ContractTr069Panel({ contractId }: { contractId: string }) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [status, setStatus] = useState<Tr069Status | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rebooting, setRebooting] = useState(false);
  const [confirmReboot, setConfirmReboot] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingChannel, setSavingChannel] = useState(false);
  const [channelChoice, setChannelChoice] = useState<{ band: '2.4' | '5'; channel: number; ssid: string } | null>(null);
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [apply5g, setApply5g] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<Tr069Status>(`/isp/contracts/${contractId}/tr069`);
      setStatus(data);
      const networks = data.networks || [];
      setSsid(preferredNetwork(networks)?.ssid || '');
      setPassword(storedPassword(networks));
    } catch (error: any) {
      setStatus(null);
      toastError(error.response?.data?.message || 'Erro ao consultar o TR-069');
    } finally {
      setLoading(false);
    }
  }, [contractId, toastError]);

  useEffect(() => {
    load();
  }, [load]);

  const refreshFromRouter = async () => {
    setRefreshing(true);
    try {
      const { data } = await api.post<Tr069Status>(`/isp/contracts/${contractId}/tr069/sincronizar`);
      setStatus(data);
      const networks = data.networks || [];
      setSsid(preferredNetwork(networks)?.ssid || '');
      setPassword(storedPassword(networks));
      toastSuccess(data.message || 'Consulta ao roteador concluida');
    } catch (error: any) {
      toastError(error.response?.data?.message || 'O roteador nao respondeu');
    } finally {
      setRefreshing(false);
    }
  };

  const rebootRouter = async () => {
    setRebooting(true);
    try {
      const { data } = await api.post<{ message?: string }>(`/isp/contracts/${contractId}/tr069/reiniciar`);
      setConfirmReboot(false);
      toastSuccess(data.message || 'Reinicio enviado');
    } catch (error: any) {
      toastError(error.response?.data?.message || 'Nao foi possivel reiniciar o roteador');
    } finally {
      setRebooting(false);
    }
  };

  const applyChannel = async () => {
    if (!channelChoice) return;
    setSavingChannel(true);
    try {
      const { data } = await api.post(`/isp/contracts/${contractId}/tr069/wifi/canal`, {
        band: channelChoice.band,
        channel: channelChoice.channel,
      });
      setChannelChoice(null);
      toastSuccess(data.message || 'Canal atualizado');
      await load();
    } catch (error: any) {
      toastError(error.response?.data?.message || 'Erro ao trocar o canal');
    } finally {
      setSavingChannel(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const current = storedPassword(status?.networks || []);
      const typed = password.trim();
      const { data } = await api.post(`/isp/contracts/${contractId}/tr069/wifi`, {
        ssid: ssid.trim() || undefined,
        password: typed && typed !== current ? typed : undefined,
        apply_5g: apply5g,
      });
      toastSuccess(data.message || 'Wi-Fi atualizado');
      await load();
    } catch (error: any) {
      toastError(error.response?.data?.message || 'Erro ao alterar o Wi-Fi');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="provix-card flex items-center gap-2 p-6 text-sm text-gray-500">
        <Loader2 size={16} className="animate-spin" />
        Consultando o GenieACS
      </div>
    );
  }

  if (!status?.configured) {
    return (
      <div className="provix-card flex flex-col items-center gap-2 p-10 text-center text-sm text-gray-500">
        <Radio size={28} />
        {status?.message || 'Nenhuma integracao TR-069 ativa para este contrato'}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="provix-card p-4 text-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <span className={`h-2.5 w-2.5 rounded-full ${status.online ? 'bg-green-500' : 'bg-red-500'}`} />
            {status.found ? (status.online ? 'Contato recente' : 'Sem contato recente') : 'Nao localizado'}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refreshFromRouter}
              disabled={refreshing || rebooting || !status.found}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-xs disabled:opacity-40 dark:border-gray-600"
            >
              {refreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              Sincronizar
            </button>
            {confirmReboot ? (
              <>
                <button
                  type="button"
                  onClick={rebootRouter}
                  disabled={rebooting}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-600 px-3 py-1.5 text-xs text-red-600 disabled:opacity-40"
                >
                  {rebooting ? <Loader2 size={14} className="animate-spin" /> : <Power size={14} />}
                  Confirmar reinicio
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReboot(false)}
                  disabled={rebooting}
                  className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-xs disabled:opacity-40 dark:border-gray-600"
                >
                  Cancelar
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReboot(true)}
                disabled={refreshing || rebooting || !status.found}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-xs disabled:opacity-40 dark:border-gray-600"
              >
                <Power size={14} />
                Reiniciar
              </button>
            )}
          </div>
        </div>
        <p className="text-gray-500">{status.message}</p>
        {status.found && (
          <dl className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <div><dt className="text-xs text-gray-500">Fabricante</dt><dd>{status.manufacturer || '—'}</dd></div>
            <div><dt className="text-xs text-gray-500">Modelo</dt><dd>{status.model || '—'}</dd></div>
            <div><dt className="text-xs text-gray-500">Serial</dt><dd className="font-mono text-xs">{status.serial_number || '—'}</dd></div>
            <div><dt className="text-xs text-gray-500">Ultimo contato</dt><dd>{formatInform(status.last_inform)}</dd></div>
            <div><dt className="text-xs text-gray-500">IP PPPoE</dt><dd className="font-mono text-xs">{status.link?.pppoe_ip || '—'}</dd></div>
            <div><dt className="text-xs text-gray-500">Login PPPoE</dt><dd className="font-mono text-xs">{status.link?.pppoe_login || '—'}</dd></div>
            <div><dt className="text-xs text-gray-500">Senha PPPoE</dt><dd className="font-mono text-xs">{status.link?.pppoe_password || 'Não informada pelo roteador'}</dd></div>
            <div><dt className="text-xs text-gray-500">DNS</dt><dd className="font-mono text-xs">{status.link?.dns || '—'}</dd></div>
            <div><dt className="text-xs text-gray-500">MAC</dt><dd className="font-mono text-xs">{status.link?.mac || '—'}</dd></div>
            <div><dt className="text-xs text-gray-500">NAT</dt><dd>{formatNat(status.link?.nat)}</dd></div>
            <div><dt className="text-xs text-gray-500">Sinal óptico</dt><dd>{formatOptical(status.link)}</dd></div>
            <div><dt className="text-xs text-gray-500">VLAN</dt><dd>{status.link?.vlan || '—'}</dd></div>
          </dl>
        )}
      </div>

      {status.found && (
        <>
          <div className="provix-card space-y-3 p-4">
          <form onSubmit={save} className="space-y-3">
            <h3 className="text-sm font-semibold">Alterar Wi-Fi</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block text-sm">
                Nome da rede
                <input
                  className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                  value={ssid}
                  maxLength={29}
                  onChange={(event) => setSsid(event.target.value)}
                />
              </label>
              <label className="block text-sm">
                Senha
                <input
                  type="text"
                  autoComplete="off"
                  className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                  value={password}
                  maxLength={63}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="8 a 63 caracteres"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={apply5g} onChange={(event) => setApply5g(event.target.checked)} />
              Rede 5 GHz com o mesmo nome e sufixo -5G, e a mesma senha
            </label>
            <button type="submit" disabled={saving} className="btn-primary inline-flex items-center gap-2">
              {saving && <Loader2 size={14} className="animate-spin" />}
              Aplicar
            </button>
          </form>

          <div className="space-y-4 border-t border-gray-200 pt-3 dark:border-gray-700">
            {(['2.4', '5'] as const).map((band) => {
              const radio = (status.radios || []).find((item) => item.band === band);
              const label = band === '2.4' ? '2,4 GHz' : '5 GHz';
              return (
                <div key={band}>
                  <div className="mb-2 text-sm font-medium">
                    Canais {label}
                    {radio?.ssid ? <span className="ml-2 font-normal text-gray-500">{radio.ssid}</span> : null}
                  </div>
                  {!radio || radio.channels.length === 0 ? (
                    <p className="text-sm text-gray-500">
                      O roteador nao informou os canais desta faixa. Use Sincronizar.
                    </p>
                  ) : (
                    <>
                      {radio.auto && (
                        <p className="mb-2 text-xs text-gray-500">O roteador esta escolhendo o canal automaticamente.</p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {radio.channels.map((channel) => {
                          const current = channel === radio.channel;
                          return (
                            <button
                              key={channel}
                              type="button"
                              disabled={savingChannel || current}
                              onClick={() => setChannelChoice({ band, channel, ssid: radio.ssid })}
                              className={`min-w-10 rounded-lg border px-2 py-1 text-sm ${
                                current
                                  ? 'border-green-600 bg-green-600 text-white'
                                  : 'border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-900'
                              }`}
                            >
                              {channel}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
            {channelChoice && (
              <div className="rounded-lg border border-amber-500/60 p-3 text-sm">
                <p className="font-medium">Deseja trocar o canal do Wi-Fi?</p>
                <p className="mt-1">Rede: {channelChoice.ssid}</p>
                <p>Canal novo: {channelChoice.channel}</p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={savingChannel}
                    onClick={applyChannel}
                    className="btn-primary inline-flex items-center gap-2"
                  >
                    {savingChannel && <Loader2 size={14} className="animate-spin" />}
                    Confirmar
                  </button>
                  <button
                    type="button"
                    disabled={savingChannel}
                    onClick={() => setChannelChoice(null)}
                    className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm dark:border-gray-600"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
          </div>

          <div className="provix-card overflow-x-auto p-4">
            <h3 className="mb-3 text-sm font-semibold">Redes</h3>
            {status.networks.length === 0 ? (
              <p className="text-sm text-gray-500">Nenhuma rede gravada no GenieACS.</p>
            ) : (
              <table className="provix-table w-full table-fixed text-left text-sm">
                <thead>
                  <tr>
                    <th className="w-32">Faixa</th>
                    <th>Nome</th>
                    <th className="w-48">Senha</th>
                  </tr>
                </thead>
                <tbody>
                  {status.networks.map((network) => (
                    <tr key={`${network.band}-${network.ssid}`}>
                      <td className="whitespace-nowrap">{bandLabel[network.band]}</td>
                      <td className="break-all">{network.ssid}</td>
                      <td className="font-mono text-xs">
                        {network.password?.trim() || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="provix-card overflow-x-auto p-4">
            <h3 className="mb-3 text-sm font-semibold">Dispositivos conectados</h3>
            {(status.devices || []).length === 0 ? (
              <p className="text-sm text-gray-500">
                Nenhum dispositivo informado pelo roteador. Use Sincronizar para ler a lista atual.
              </p>
            ) : (
              <table className="provix-table w-full text-left text-sm">
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th>Nome</th>
                    <th>IP</th>
                    <th>MAC</th>
                    <th>Conexao</th>
                  </tr>
                </thead>
                <tbody>
                  {(status.devices || []).map((device) => (
                    <tr key={`${device.mac || device.ip || device.name}-${device.connection}`}>
                      <td className="whitespace-nowrap">{device.device_type}</td>
                      <td className="break-all">{device.name}</td>
                      <td className="font-mono text-xs">{device.ip || '—'}</td>
                      <td className="font-mono text-xs">{device.mac || '—'}</td>
                      <td className="whitespace-nowrap">{device.connection}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
