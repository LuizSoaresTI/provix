'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  IoEyeOffOutline,
  IoEyeOutline,
  IoHardwareChipOutline,
  IoLaptopOutline,
  IoPhonePortraitOutline,
  IoPowerOutline,
  IoRadioOutline,
  IoRefreshOutline,
  IoSyncOutline,
  IoTvOutline,
  IoWifiOutline,
} from 'react-icons/io5';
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
  '2.4': '2.4 GHz',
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
    network.enabled !== false &&
    !/guest|visita/i.test(network.ssid) &&
    !/^(2g|5g|2\.4g|5ghz)$/i.test(network.ssid.trim());
  return (
    networks.find((network) => network.band === '2.4' && usable(network)) ||
    networks.find((network) => usable(network)) ||
    networks.find((network) => network.band === '2.4') ||
    networks[0]
  );
}

function formatDbm(value?: number | null) {
  if (value == null || Number.isNaN(value)) return null;
  return `${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} dBm`;
}

function formatOptical(link?: CpeLink | null) {
  const rx = formatDbm(link?.optical_rx_dbm);
  const tx = formatDbm(link?.optical_tx_dbm);
  if (!rx && !tx) return '—';
  return [rx ? `Recepção: ${rx}` : '', tx ? `Transmissão: ${tx}` : ''].filter(Boolean).join(' • ');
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

function DeviceTypeIcon({ type }: { type?: string }) {
  const norm = (type || '').toLowerCase();
  if (norm.includes('cel') || norm.includes('phone') || norm.includes('mobile')) {
    return <IoPhonePortraitOutline size={14} className="flex-shrink-0 text-gray-500 dark:text-white/55" />;
  }
  if (norm.includes('comp') || norm.includes('note') || norm.includes('pc') || norm.includes('desk')) {
    return <IoLaptopOutline size={14} className="flex-shrink-0 text-gray-500 dark:text-white/55" />;
  }
  if (norm.includes('tv')) {
    return <IoTvOutline size={14} className="flex-shrink-0 text-gray-500 dark:text-white/55" />;
  }
  return <IoHardwareChipOutline size={14} className="flex-shrink-0 text-gray-500 dark:text-white/55" />;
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
  const [channelChoice, setChannelChoice] = useState<{
    band: '2.4' | '5';
    channel: number;
    ssid: string;
  } | null>(null);
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [showWifiPass, setShowWifiPass] = useState(true);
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
      const { data } = await api.post<Tr069Status>(
        `/isp/contracts/${contractId}/tr069/sincronizar`,
      );
      setStatus(data);
      const networks = data.networks || [];
      setSsid(preferredNetwork(networks)?.ssid || '');
      setPassword(storedPassword(networks));
      toastSuccess(data.message || 'Consulta ao roteador concluída');
    } catch (error: any) {
      toastError(error.response?.data?.message || 'O roteador não respondeu');
    } finally {
      setRefreshing(false);
    }
  };

  const rebootRouter = async () => {
    setRebooting(true);
    try {
      const { data } = await api.post<{ message?: string }>(
        `/isp/contracts/${contractId}/tr069/reiniciar`,
      );
      setConfirmReboot(false);
      toastSuccess(data.message || 'Reinício enviado');
    } catch (error: any) {
      toastError(error.response?.data?.message || 'Não foi possível reiniciar o roteador');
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
      <div className="flex items-center justify-center gap-2 rounded-[20px] border border-black/[0.06] bg-white py-14 text-xs text-gray-500 dark:border-white/[0.08] dark:bg-[#15171C]">
        <IoSyncOutline size={18} className="animate-spin" />
        <span>Consultando o GenieACS...</span>
      </div>
    );
  }

  if (!status?.configured) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-[20px] border border-black/[0.06] bg-white p-10 text-center text-xs text-gray-500 dark:border-white/[0.08] dark:bg-[#15171C]">
        <IoRadioOutline size={26} className="text-gray-300 dark:text-white/25" />
        <span>{status?.message || 'Nenhuma integração TR-069 ativa para este contrato'}</span>
      </div>
    );
  }

  const devices = status.devices || [];
  const inp =
    'w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs text-gray-900 placeholder:text-gray-400 outline-none transition-colors focus:border-[#111215] dark:border-white/10 dark:bg-white/[0.04] dark:text-white';

  return (
    <div className="space-y-4">
      {/* Linha 1: Status do Roteador (CPE) + Alterar Configurações Wi-Fi */}
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
        {/* Card Esquerdo: Status do Roteador (CPE) */}
        <div
          className={`rounded-[20px] border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] ${
            status.found ? 'xl:col-span-6' : 'xl:col-span-12'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-[14px] font-bold text-gray-900 dark:text-white">
              <IoRadioOutline size={16} className="text-gray-700 dark:text-white/80" />
              <span>Status do Roteador (CPE)</span>
            </h3>

            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  status.found && status.online
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : status.found
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                      : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    status.found && status.online
                      ? 'bg-emerald-500'
                      : status.found
                        ? 'bg-amber-500'
                        : 'bg-rose-500'
                  }`}
                />
                {status.found
                  ? status.online
                    ? 'Contato recente'
                    : 'Sem contato recente'
                  : 'Não localizado'}
              </span>
              <span className="rounded-full border border-black/[0.07] bg-[#FAFBFD] px-2.5 py-0.5 text-[10.5px] font-semibold text-gray-600 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/70">
                GenieACS
              </span>
            </div>
          </div>

          {/* Botões Sincronizar / Reiniciar */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refreshFromRouter}
              disabled={refreshing || rebooting || !status.found}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
            >
              <IoRefreshOutline size={13} className={refreshing ? 'animate-spin' : ''} />
              <span>{refreshing ? 'Sincronizando...' : 'Sincronizar'}</span>
            </button>

            {confirmReboot ? (
              <>
                <button
                  type="button"
                  onClick={rebootRouter}
                  disabled={rebooting}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-100 disabled:opacity-40 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-400"
                >
                  {rebooting ? (
                    <IoSyncOutline size={13} className="animate-spin" />
                  ) : (
                    <IoPowerOutline size={13} />
                  )}
                  <span>Confirmar reinício</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReboot(false)}
                  disabled={rebooting}
                  className="inline-flex items-center gap-1 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-[#F5F6F8] disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/75"
                >
                  Cancelar
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReboot(true)}
                disabled={refreshing || rebooting || !status.found}
                className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
              >
                <IoPowerOutline size={13} />
                <span>Reiniciar</span>
              </button>
            )}
          </div>

          {!status.found && status.message && (
            <p className="mt-4 text-xs text-gray-500 dark:text-white/55">{status.message}</p>
          )}

          {status.found && (
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3.5 border-t border-black/[0.06] pt-4 text-xs dark:border-white/[0.08]">
              <div>
                <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                  Fabricante
                </dt>
                <dd className="mt-0.5 font-semibold text-gray-900 dark:text-white">
                  {status.manufacturer || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">Modelo</dt>
                <dd className="mt-0.5 font-semibold text-gray-900 dark:text-white">
                  {status.model || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">Serial</dt>
                <dd className="mt-0.5 font-mono font-semibold text-gray-900 dark:text-white">
                  {status.serial_number || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">MAC</dt>
                <dd className="mt-0.5 font-mono font-semibold text-gray-900 dark:text-white">
                  {status.link?.mac || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                  Último contato
                </dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-gray-900 dark:text-white">
                  {formatInform(status.last_inform)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                  IP PPPoE
                </dt>
                <dd className="mt-0.5 font-mono font-semibold text-gray-900 dark:text-white">
                  {status.link?.pppoe_ip || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                  Login PPPoE
                </dt>
                <dd className="mt-0.5 font-mono font-semibold text-gray-900 dark:text-white">
                  {status.link?.pppoe_login || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                  Senha PPPoE
                </dt>
                <dd className="mt-0.5 font-mono font-medium text-gray-700 dark:text-white/80">
                  {status.link?.pppoe_password || 'Não informada pelo roteador'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">DNS</dt>
                <dd className="mt-0.5 font-mono font-semibold text-gray-900 dark:text-white">
                  {status.link?.dns || '—'}
                </dd>
              </div>
              <div className="flex items-start gap-6">
                <div>
                  <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">NAT</dt>
                  <dd className="mt-0.5 font-semibold text-gray-900 dark:text-white">
                    {formatNat(status.link?.nat)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">VLAN</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-gray-900 dark:text-white">
                    {status.link?.vlan || '—'}
                  </dd>
                </div>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                  Sinal óptico
                </dt>
                <dd className="mt-0.5 font-semibold text-gray-900 dark:text-white">
                  {formatOptical(status.link)}
                </dd>
              </div>
            </dl>
          )}
        </div>

        {/* Card Direito: Alterar Configurações Wi-Fi */}
        {status.found && (
          <div className="flex flex-col rounded-[20px] border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] xl:col-span-6">
            <h3 className="mb-4 flex items-center gap-2 text-[14px] font-bold text-gray-900 dark:text-white">
              <IoWifiOutline size={16} className="text-gray-700 dark:text-white/80" />
              <span>Alterar Configurações Wi-Fi</span>
            </h3>

            <form onSubmit={save} className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-[11.5px] font-semibold text-gray-700 dark:text-white/80">
                  Nome da rede (SSID)
                </label>
                <input
                  className={inp}
                  value={ssid}
                  maxLength={29}
                  onChange={(event) => setSsid(event.target.value)}
                  placeholder="Nome da rede Wi-Fi"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11.5px] font-semibold text-gray-700 dark:text-white/80">
                  Senha Wi-Fi
                </label>
                <div className="relative">
                  <input
                    type={showWifiPass ? 'text' : 'password'}
                    autoComplete="off"
                    className={`${inp} pr-9 font-mono`}
                    value={password}
                    maxLength={63}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="8 a 63 caracteres"
                  />
                  <button
                    type="button"
                    onClick={() => setShowWifiPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 dark:hover:text-white"
                    title={showWifiPass ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showWifiPass ? <IoEyeOffOutline size={15} /> : <IoEyeOutline size={15} />}
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-700 dark:text-white/80">
                <input
                  type="checkbox"
                  checked={apply5g}
                  onChange={(event) => setApply5g(event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-gray-300 accent-[#111215]"
                />
                <span>Rede 5 GHz com o mesmo nome e sufixo -5G, e a mesma senha</span>
              </label>

              <div>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#111215] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215] dark:hover:bg-gray-200"
                >
                  {saving && <IoSyncOutline size={13} className="animate-spin" />}
                  <span>Aplicar Alterações</span>
                </button>
              </div>
            </form>

            {/* Canais 2.4 GHz e 5 GHz */}
            <div className="mt-5 space-y-4 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
              {(['2.4', '5'] as const).map((band) => {
                const radio = (status.radios || []).find((item) => item.band === band);
                const label = band === '2.4' ? '2.4 GHz' : '5 GHz';
                return (
                  <div key={band}>
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-gray-900 dark:text-white">
                        Canais {label}
                      </span>
                      {radio?.ssid && (
                        <span className="font-mono text-[11px] text-gray-400 dark:text-white/45">
                          {radio.ssid}
                        </span>
                      )}
                    </div>

                    {!radio || radio.channels.length === 0 ? (
                      <p className="text-xs text-gray-400">
                        O roteador não informou os canais desta faixa. Use Sincronizar.
                      </p>
                    ) : (
                      <>
                        {radio.auto && (
                          <p className="mb-2 text-[11px] text-gray-400">
                            Seleção automática de canal ativa no roteador.
                          </p>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          {radio.channels.map((channel) => {
                            const current = channel === radio.channel;
                            return (
                              <button
                                key={channel}
                                type="button"
                                disabled={savingChannel || current}
                                onClick={() =>
                                  setChannelChoice({ band, channel, ssid: radio.ssid })
                                }
                                className={`min-w-[34px] rounded-lg border px-2 py-1 text-xs font-semibold tabular-nums transition-colors ${
                                  current
                                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                                    : 'border-black/[0.08] bg-white text-gray-700 hover:border-black/25 hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/80 dark:hover:bg-white/[0.08]'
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
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs dark:border-amber-500/25 dark:bg-amber-500/10">
                  <p className="font-bold text-amber-900 dark:text-amber-200">
                    Deseja trocar o canal do Wi-Fi?
                  </p>
                  <p className="mt-1 text-amber-800/85 dark:text-amber-200/80">
                    Rede: <strong>{channelChoice.ssid}</strong> • Novo canal:{' '}
                    <strong>{channelChoice.channel}</strong>
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={savingChannel}
                      onClick={applyChannel}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#111215] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
                    >
                      {savingChannel && <IoSyncOutline size={12} className="animate-spin" />}
                      <span>Confirmar</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingChannel}
                      onClick={() => setChannelChoice(null)}
                      className="rounded-xl border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.05] dark:text-white/80"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Linha 2: Redes Wi-Fi & SSIDs */}
      {status.found && (
        <div className="overflow-hidden rounded-[20px] border border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
          <div className="border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.08]">
            <h3 className="flex items-center gap-2 text-[14px] font-bold text-gray-900 dark:text-white">
              <IoWifiOutline size={16} className="text-gray-700 dark:text-white/80" />
              <span>Redes Wi-Fi &amp; SSIDs</span>
            </h3>
          </div>

          {status.networks.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-gray-400">
              Nenhuma rede gravada no GenieACS.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:border-white/[0.08] dark:text-white/45">
                    <th className="py-3 pl-5 pr-3">Faixa</th>
                    <th className="px-3 py-3">Nome da Rede (SSID)</th>
                    <th className="px-3 py-3">Senha</th>
                    <th className="py-3 pl-3 pr-5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {status.networks.map((network) => {
                    const active = network.enabled !== false;
                    return (
                      <tr
                        key={`${network.band}-${network.ssid}`}
                        className="transition-colors hover:bg-[#FAFBFD] dark:hover:bg-white/[0.02]"
                      >
                        <td className="whitespace-nowrap py-3.5 pl-5 pr-3 font-medium text-gray-700 dark:text-white/80">
                          {bandLabel[network.band]}
                        </td>
                        <td className="break-all px-3 py-3.5 font-semibold text-gray-900 dark:text-white">
                          {network.ssid}
                        </td>
                        <td className="px-3 py-3.5 font-mono text-xs text-gray-700 dark:text-white/80">
                          {network.password?.trim() || '—'}
                        </td>
                        <td className="whitespace-nowrap py-3.5 pl-3 pr-5 text-right">
                          {active ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Ativa
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-semibold text-gray-500 dark:bg-white/[0.08] dark:text-white/55">
                              <span className="h-1.5 w-1.5 rounded-full bg-gray-400" />
                              Inativa
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Linha 3: Dispositivos Conectados */}
      {status.found && (
        <div className="overflow-hidden rounded-[20px] border border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
          <div className="flex flex-wrap items-center gap-2.5 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.08]">
            <h3 className="flex items-center gap-2 text-[14px] font-bold text-gray-900 dark:text-white">
              <IoLaptopOutline size={16} className="text-gray-700 dark:text-white/80" />
              <span>Dispositivos Conectados</span>
            </h3>
            <span className="rounded-full bg-[#F5F6F8] px-2.5 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-white/[0.07] dark:text-white/70">
              {devices.length} {devices.length === 1 ? 'dispositivo ativo' : 'dispositivos ativos'}
            </span>
          </div>

          {devices.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-gray-400">
              Nenhum dispositivo informado pelo roteador. Use Sincronizar para ler a lista atual.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:border-white/[0.08] dark:text-white/45">
                    <th className="py-3 pl-5 pr-3">Tipo</th>
                    <th className="px-3 py-3">Nome</th>
                    <th className="px-3 py-3">Endereço IP</th>
                    <th className="px-3 py-3">MAC Address</th>
                    <th className="py-3 pl-3 pr-5 text-right">Conexão</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {devices.map((device) => (
                    <tr
                      key={`${device.mac || device.ip || device.name}-${device.connection}`}
                      className="transition-colors hover:bg-[#FAFBFD] dark:hover:bg-white/[0.02]"
                    >
                      <td className="whitespace-nowrap py-3.5 pl-5 pr-3 font-medium text-gray-700 dark:text-white/80">
                        <span className="inline-flex items-center gap-2">
                          <DeviceTypeIcon type={device.device_type} />
                          <span>{device.device_type}</span>
                        </span>
                      </td>
                      <td className="break-all px-3 py-3.5 font-semibold text-gray-900 dark:text-white">
                        {device.name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5 font-mono text-xs text-gray-700 dark:text-white/80">
                        {device.ip || '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5 font-mono text-xs text-gray-600 dark:text-white/65">
                        {device.mac || '—'}
                      </td>
                      <td className="whitespace-nowrap py-3.5 pl-3 pr-5 text-right font-medium text-gray-700 dark:text-white/80">
                        {device.connection}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
