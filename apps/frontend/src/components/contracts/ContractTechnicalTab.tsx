'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, RotateCcw, KeyRound, Activity, History, Wifi, ScrollText, X, Unlink, FileSearch } from 'lucide-react';
import {
  getPppoeSession,
  getPppoeHistory,
  syncPppoeLogs,
  pullMikrotikLogs,
  getRadiusLogs,
  unbindRadiusMac,
  restartPppoeSession,
  resetRadiusCredential,
} from '@/lib/isp-api';
import ContractOnuTab from './ContractOnuTab';
import ContractFixedIpSection from './ContractFixedIpSection';
import RemoteAccessModal from './RemoteAccessModal';
import { TabBar } from '@/components/ui/TabBar';
import { useToast } from '@/components/ui/Toast';

type SubTab = 'conexao' | 'logs' | 'fttx';

type RadiusAuthLog = {
  authdate?: string;
  reply?: string;
  pass?: string;
  username?: string;
  callingstationid?: string | null;
};

/** authdate do FreeRADIUS e UTC; TIMESTAMP MySQL (session -03) desloca +3h no ISO com Z. */
function formatRadiusAuthDate(authdate?: string | null): string {
  if (!authdate) return '—';
  const raw = String(authdate).trim();
  let date: Date;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw)) {
    date = new Date(new Date(raw).getTime() - 3 * 60 * 60 * 1000);
  } else {
    // Opcao A: string naive (sem TZ) → interpretar como UTC
    const iso = raw.includes('T') ? raw : raw.replace(' ', 'T');
    date = new Date(`${iso}Z`);
  }
  return date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function formatBytesDisplay(n: number) {
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = n;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v.toFixed(1)} ${units[u]}`;
}

function formatBitsPerSecond(bps: number) {
  if (!bps || bps <= 0) return '0 bps';
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
  if (bps >= 1_000) return `${(bps / 1_000).toFixed(1)} Kbps`;
  return `${Math.round(bps)} bps`;
}

function getConnectionBadge(contractStatus: string, online: boolean) {
  if (contractStatus === 'cancelled') {
    return (
      <span className="flex items-center gap-2 text-red-500 font-semibold">
        <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
        CANCELADO
      </span>
    );
  }
  if (online && contractStatus === 'suspended') {
    return (
      <span className="flex items-center gap-2 text-[#F97316] font-semibold">
        <span className="w-2.5 h-2.5 rounded-full bg-[#F97316] animate-pulse" />
        SUSPENSO
      </span>
    );
  }
  if (online) {
    return (
      <span className="flex items-center gap-2 text-green-500 font-semibold">
        <span className="w-2.5 h-2.5 rounded-full bg-green-500" />
        ONLINE
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 text-red-500 font-semibold">
      <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
      OFFLINE
      {contractStatus === 'suspended' ? (
        <span className="text-xs font-medium text-[#F97316]">(contrato suspenso)</span>
      ) : null}
    </span>
  );
}

export default function ContractTechnicalTab({
  contractId,
  clientName,
  nasId,
  ipAddress,
  onContractUpdated,
}: {
  contractId: string;
  clientName?: string;
  nasId?: number | string | null;
  ipAddress?: string | null;
  onContractUpdated?: () => void;
}) {
  const [subTab, setSubTab] = useState<SubTab>('conexao');
  const [session, setSession] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loadingSession, setLoadingSession] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [pullingMikrotikLogs, setPullingMikrotikLogs] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(50);
  const [sessionError, setSessionError] = useState('');
  const [showRemoteAccessModal, setShowRemoteAccessModal] = useState(false);
  const [showRadiusLogsModal, setShowRadiusLogsModal] = useState(false);
  const [radiusLogs, setRadiusLogs] = useState<RadiusAuthLog[]>([]);
  const [loadingRadiusLogs, setLoadingRadiusLogs] = useState(false);
  const [radiusLogsError, setRadiusLogsError] = useState('');
  const [radiusLogsMode, setRadiusLogsMode] = useState<string>('');
  const [unbindingMac, setUnbindingMac] = useState(false);
  const [restartingSession, setRestartingSession] = useState(false);
  const [resettingRadius, setResettingRadius] = useState(false);
  const [trafficRates, setTrafficRates] = useState({ downloadBps: 0, uploadBps: 0 });
  const trafficSampleRef = useRef<{ bytesIn: number; bytesOut: number; at: number } | null>(null);
  const onContractUpdatedRef = useRef(onContractUpdated);
  const lastMacNotifiedRef = useRef<string | null>(null);
  const sessionReqIdRef = useRef(0);
  const toast = useToast();

  useEffect(() => {
    onContractUpdatedRef.current = onContractUpdated;
  }, [onContractUpdated]);

  useEffect(() => {
    lastMacNotifiedRef.current = null;
    trafficSampleRef.current = null;
    sessionReqIdRef.current += 1;
  }, [contractId]);

  const loadSession = useCallback(async () => {
    const reqId = ++sessionReqIdRef.current;
    setLoadingSession(true);
    setSessionError('');
    try {
      const { data } = await getPppoeSession(contractId);
      if (reqId !== sessionReqIdRef.current) return;

      const now = Date.now();
      const sample = trafficSampleRef.current;
      if (data.online && sample) {
        const elapsedSec = (now - sample.at) / 1000;
        if (elapsedSec >= 1) {
          const downloadBps = Math.max(
            0,
            ((Number(data.bytes_in || 0) - sample.bytesIn) * 8) / elapsedSec,
          );
          const uploadBps = Math.max(
            0,
            ((Number(data.bytes_out || 0) - sample.bytesOut) * 8) / elapsedSec,
          );
          setTrafficRates({ downloadBps, uploadBps });
        }
      } else if (data.online) {
        setTrafficRates({ downloadBps: 0, uploadBps: 0 });
      }
      if (data.online) {
        trafficSampleRef.current = {
          bytesIn: Number(data.bytes_in || 0),
          bytesOut: Number(data.bytes_out || 0),
          at: now,
        };
      } else {
        trafficSampleRef.current = null;
        setTrafficRates({ downloadBps: 0, uploadBps: 0 });
      }
      setSession(data);

      // Notifica o pai so quando o MAC muda — evita loop de reload
      // (onContractUpdated instavel recriava loadSession e o useEffect reconsultava forever).
      const mac = data?.online && data?.caller_id ? String(data.caller_id) : null;
      if (mac && mac !== lastMacNotifiedRef.current) {
        lastMacNotifiedRef.current = mac;
        onContractUpdatedRef.current?.();
      }
    } catch (e: any) {
      if (reqId !== sessionReqIdRef.current) return;
      setSessionError(e.response?.data?.message || 'Erro ao consultar sessão');
      setSession(null);
    } finally {
      if (reqId === sessionReqIdRef.current) {
        setLoadingSession(false);
      }
    }
  }, [contractId]);

  const loadHistory = useCallback(async (limit = historyLimit) => {
    setLoadingHistory(true);
    try {
      const { data } = await getPppoeHistory(contractId, limit);
      setHistory(Array.isArray(data) ? data : []);
    } catch {
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, [contractId, historyLimit]);

  useEffect(() => {
    if (subTab === 'conexao') loadSession();
  }, [subTab, loadSession]);

  useEffect(() => {
    if (subTab !== 'logs') return;
    // Precisa de nas_type / nas_name para UI do historico (Sincronizar vs Atualizar)
    loadSession();
    loadHistory();
  }, [subTab, loadSession, loadHistory]);

  useEffect(() => {
    if (subTab !== 'conexao') return;
    const t = setInterval(loadSession, 60000);
    return () => clearInterval(t);
  }, [subTab, loadSession]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncPppoeLogs(contractId);
      await loadHistory(historyLimit);
      toast.success('Logs sincronizados');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Erro ao sincronizar logs');
    } finally {
      setSyncing(false);
    }
  };

  const handlePullMikrotikLogs = async () => {
    setPullingMikrotikLogs(true);
    try {
      const { data } = await pullMikrotikLogs(contractId);
      const n = Number(data?.captured || 0);
      if (n > 0) {
        toast.success(
          `${n} evento(s) capturado(s). Veja o relatorio Logs de Autenticacao.`,
        );
      } else {
        toast.success(data?.message || 'Nenhum evento PPP novo no log do Mikrotik');
      }
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Erro ao buscar logs do Mikrotik');
    } finally {
      setPullingMikrotikLogs(false);
    }
  };

  const handleRefreshHistory = async () => {
    await loadHistory(historyLimit);
  };

  const isRadiusNas = session?.nas_type === 'radius_nas';
  const isMikrotikNas = session?.nas_type === 'mikrotik_api';
  const historyNasName = session?.nas_name || null;

  const openRadiusLogs = async () => {
    setShowRadiusLogsModal(true);
    setLoadingRadiusLogs(true);
    setRadiusLogsError('');
    setRadiusLogs([]);
    setRadiusLogsMode('');
    try {
      const { data } = await getRadiusLogs(contractId, 100);
      setRadiusLogs(Array.isArray(data?.logs) ? data.logs : []);
      setRadiusLogsMode(String(data?.mode || ''));
      if (data?.applicable === false && data?.message) {
        setRadiusLogsError(data.message);
      }
    } catch (e: any) {
      setRadiusLogsError(e.response?.data?.message || 'Erro ao carregar logs RADIUS');
    } finally {
      setLoadingRadiusLogs(false);
    }
  };

  const handleUnbindMac = async () => {
    if (
      !confirm(
        'Remover MAC vinculado no RADIUS? O cliente podera autenticar com outro equipamento e o novo MAC sera vinculado automaticamente.',
      )
    ) {
      return;
    }
    setUnbindingMac(true);
    try {
      const { data } = await unbindRadiusMac(contractId);
      alert(data?.message || 'MAC desvinculado');
      lastMacNotifiedRef.current = null;
      await loadSession();
      onContractUpdatedRef.current?.();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao remover MAC');
    } finally {
      setUnbindingMac(false);
    }
  };

  const handleRestartSession = async () => {
    if (
      !confirm(
        'Encerrar a sessao PPPoE atual? O cliente sera desconectado e deve reconectar sozinho em instantes, com a mesma senha.',
      )
    ) {
      return;
    }
    setRestartingSession(true);
    try {
      const { data } = await restartPppoeSession(contractId);
      if (data?.success) {
        toast.success(data.message || 'Sessao encerrada. Aguardando reconexao...');
        window.setTimeout(() => {
          loadSession();
        }, 4000);
      } else {
        toast.error(data?.message || 'Nao foi possivel encerrar a sessao');
      }
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Erro ao reiniciar sessao');
    } finally {
      setRestartingSession(false);
    }
  };

  const handleResetRadius = async () => {
    if (
      !confirm(
        'Regravar a credencial RADIUS deste contrato do zero (login, senha e banda do plano atual)? Isso corrige inconsistencias entre o contrato e o FreeRADIUS. A sessao atual NAO sera desconectada — use Reiniciar Sessao se quiser forcar reconexao.',
      )
    ) {
      return;
    }
    setResettingRadius(true);
    try {
      const { data } = await resetRadiusCredential(contractId);
      if (data?.success) {
        toast.success(data.message || 'Credencial RADIUS regravada');
        await loadSession();
      } else {
        toast.error(data?.message || 'Nao foi possivel resetar a credencial RADIUS');
      }
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Erro ao resetar RADIUS');
    } finally {
      setResettingRadius(false);
    }
  };

  const subTabs = [
    { id: 'conexao', label: 'Conexao', icon: Activity },
    { id: 'logs', label: 'Logs de Conexao', icon: History },
    { id: 'fttx', label: 'FTTx / ONU', icon: Wifi },
  ];

  const isSuspended = session?.contract_status === 'suspended';
  const showSessionDetails =
    session?.online ||
    (session?.nas_type === 'radius_nas' && !!session?.bound_mac);

  return (
    <div className="space-y-4">
      <ContractFixedIpSection
        contractId={contractId}
        nasId={nasId}
        ipAddress={ipAddress}
        onUpdated={() => onContractUpdated?.()}
      />

      <TabBar tabs={subTabs} active={subTab} onChange={(id) => setSubTab(id as SubTab)} />

      {subTab === 'conexao' && (
        <div className="provix-card text-sm">
          <div className="flex items-center justify-between mb-4">
            {loadingSession ? (
              <span className="flex items-center gap-2 text-gray-500">
                <Loader2 size={16} className="animate-spin" /> Consultando Mikrotik...
              </span>
            ) : session ? (
              <span className="flex items-center gap-2 flex-wrap">
                {getConnectionBadge(session.contract_status, session.online)}
                <span className="text-gray-400">•</span>
                <span className="text-gray-300 font-mono">{session.username}</span>
                {session.nas_type === 'radius_nas' && (
                  <button
                    type="button"
                    onClick={openRadiusLogs}
                    className="btn-neutral ml-1"
                    title="Logs de autenticacao RADIUS"
                  >
                    <ScrollText size={14} />
                    Logs RADIUS
                  </button>
                )}
              </span>
            ) : (
              <span className="text-gray-500">Sem dados de sessão</span>
            )}
            <div className="flex items-center gap-2">
              {isMikrotikNas && (
                <button
                  type="button"
                  onClick={handlePullMikrotikLogs}
                  disabled={pullingMikrotikLogs || loadingSession}
                  className="btn-neutral disabled:opacity-50"
                  title="Busca logs PPP do Mikrotik e grava login/logout/falha em Logs de Autenticacao"
                >
                  {pullingMikrotikLogs ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <FileSearch size={14} />
                  )}
                  Buscar Logs do Mikrotik
                </button>
              )}
              {isRadiusNas && (
                <button
                  type="button"
                  onClick={handleResetRadius}
                  disabled={resettingRadius || loadingSession}
                  className="btn-secondary-orange disabled:opacity-50"
                  title="Regrava login, senha e banda no RADIUS a partir do contrato (nao desconecta a sessao)"
                >
                  {resettingRadius ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <KeyRound size={14} />
                  )}
                  Resetar Radius
                </button>
              )}
              {isRadiusNas && session?.online && (
                <button
                  type="button"
                  onClick={handleRestartSession}
                  disabled={restartingSession || loadingSession}
                  className="btn-neutral disabled:opacity-50"
                  title="Encerra a sessao RADIUS para o cliente reconectar (mesmo login/senha)"
                >
                  {restartingSession ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <RotateCcw size={14} />
                  )}
                  Reiniciar Sessao
                </button>
              )}
              <button
                type="button"
                onClick={loadSession}
                disabled={loadingSession}
                className="btn-neutral disabled:opacity-50"
              >
                <RefreshCw size={14} className={loadingSession ? 'animate-spin' : ''} />
                Atualizar
              </button>
            </div>
          </div>

          {sessionError && <p className="text-red-500 mb-3">{sessionError}</p>}

          {showSessionDetails ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <span className="text-gray-500 block">IP atribuido</span>
                {session.online && session.ip_address ? (
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={() => setShowRemoteAccessModal(true)}
                    onKeyDown={(e) => e.key === 'Enter' && setShowRemoteAccessModal(true)}
                    style={{
                      cursor: 'pointer',
                      color: '#F97316',
                      textDecoration: 'underline',
                      fontFamily: 'monospace',
                    }}
                    title="Clique para acessar o equipamento remotamente"
                  >
                    {session.ip_address}
                  </span>
                ) : (
                  <span className="font-mono">—</span>
                )}
              </div>
              <div>
                <span className="text-gray-500 block">IPv6 Prefix</span>
                <span className="font-mono text-xs">{session.ipv6_prefix || session.ipv6_address || '—'}</span>
              </div>
              <div>
                <span className="text-gray-500 block">IPv6 PD</span>
                <span className="font-mono text-xs">{session.ipv6_pd || '—'}</span>
              </div>
              <div><span className="text-gray-500 block">Uptime</span><span>{session.uptime || (isSuspended && !session.online ? '—' : '—')}</span></div>
              <div>
                <span className="text-gray-500 block">Interface PPPoE</span>
                <span className="font-mono text-xs">
                  {session.interface_name || session.interface || session.pppoe_server_interface || '—'}
                </span>
              </div>
              <div>
                <span className="text-gray-500 block">Caller-ID (MAC)</span>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs">
                    {session.caller_id || session.bound_mac || '—'}
                  </span>
                  {session.nas_type === 'radius_nas' &&
                    (session.bound_mac || session.caller_id) && (
                      <button
                        type="button"
                        onClick={handleUnbindMac}
                        disabled={unbindingMac}
                        className="btn-neutral text-xs disabled:opacity-50"
                        title="Remove o MAC travado no FreeRADIUS (radcheck)"
                      >
                        {unbindingMac ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Unlink size={12} />
                        )}
                        Remover MAC
                      </button>
                    )}
                </div>
              </div>
              <div><span className="text-gray-500 block">Serviço PPPoE</span><span>{session.service || '—'}</span></div>
              <div>
                <span className="text-gray-500 block">Perfil</span>
                <span className={isSuspended ? 'text-[#F97316] font-medium' : ''}>{session.profile || (isSuspended ? 'suspenso' : '—')}</span>
              </div>
              <div><span className="text-gray-500 block">NAS</span><span>{session.nas_name || '—'}</span></div>
              {session.online && (
                <div className="md:col-span-2 pt-2 border-t border-gray-100 dark:border-gray-800 space-y-2">
                  {(session.download_bps !== undefined && session.download_bps !== null) && (
                  <div>
                    <span className="text-gray-500 block mb-1">Trafego em tempo real</span>
                    <div className="flex gap-6">
                      <span>↓ Download: <strong>{formatBitsPerSecond(session.download_bps || trafficRates.downloadBps || 0)}</strong></span>
                      <span>↑ Upload: <strong>{formatBitsPerSecond(session.upload_bps || trafficRates.uploadBps || 0)}</strong></span>
                    </div>
                  </div>
                  )}
                  <div>
                    <span className="text-gray-500 block mb-1">Consumo acumulado (sessao)</span>
                    <div className="flex gap-6">
                      <span>↓ Download: <strong>{formatBytesDisplay(session.bytes_in || 0)}</strong></span>
                      <span>↑ Upload: <strong>{formatBytesDisplay(session.bytes_out || 0)}</strong></span>
                    </div>
                  </div>
                </div>
              )}
              {isSuspended && session.message && !session.online && (
                <div className="md:col-span-2 text-xs text-orange-600 dark:text-orange-400">{session.message}</div>
              )}
            </div>
          ) : (
            <div className="text-gray-500 space-y-2">
              <p>{session?.message || session?.error || 'Cliente não possui sessão PPPoE ativa no momento.'}</p>
              {session?.username && (
                <p>
                  Login PPPoE: <span className="font-mono text-gray-400">{session.username}</span>
                </p>
              )}
              {session?.nas_name && (
                <p>
                  NAS: <span className="text-gray-400">{session.nas_name}</span>
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {subTab === 'logs' && (
        <div className="provix-card text-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-medium">Histórico de conexões</h3>
            {isRadiusNas ? (
              <button
                type="button"
                onClick={handleRefreshHistory}
                disabled={loadingHistory}
                className="btn-neutral disabled:opacity-50"
              >
                <RefreshCw size={14} className={loadingHistory ? 'animate-spin' : ''} />
                Atualizar
              </button>
            ) : (
              <div className="flex items-center gap-2">
                {isMikrotikNas && (
                  <button
                    type="button"
                    onClick={handlePullMikrotikLogs}
                    disabled={pullingMikrotikLogs || syncing || loadingHistory}
                    className="btn-neutral disabled:opacity-50"
                    title="Busca logs PPP do Mikrotik e grava login/logout/falha em Logs de Autenticacao"
                  >
                    {pullingMikrotikLogs ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <FileSearch size={14} />
                    )}
                    Buscar Logs do Mikrotik
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSync}
                  disabled={syncing || loadingHistory}
                  className="btn-neutral disabled:opacity-50"
                >
                  <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
                  Sincronizar
                </button>
              </div>
            )}
          </div>

          {loadingHistory ? (
            <div className="flex justify-center py-8"><Loader2 className="animate-spin text-gray-400" /></div>
          ) : history.length === 0 ? (
            <p className="text-gray-500 text-center py-6">
              {historyNasName
                ? `Nenhuma sessão registrada para o NAS ${historyNasName}.`
                : isRadiusNas
                  ? 'Nenhuma sessão RADIUS registrada ainda.'
                  : 'Nenhuma sessão registrada. Suspenda/reative o contrato ou sincronize logs do Mikrotik.'}
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="provix-table">
                  <thead>
                    <tr>
                      <th>Conexao</th>
                      <th>Desconexao</th>
                      <th>Duracao</th>
                      <th>IP</th>
                      <th>IPv6 Prefix</th>
                      <th>IPv6 PD</th>
                      <th>Download</th>
                      <th>Upload</th>
                      <th>Motivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((row: any) => (
                      <tr
                        key={row.id}
                        className={`border-b border-gray-100 dark:border-gray-800 last:border-0 ${row.is_active ? 'bg-orange-50/50 dark:bg-orange-950/20' : ''}`}
                      >
                        <td className="p-2 whitespace-nowrap">
                          {row.connected_at ? formatRadiusAuthDate(row.connected_at) : '—'}
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          {row.disconnected_at
                            ? formatRadiusAuthDate(row.disconnected_at)
                            : 'Ativa'}
                        </td>
                        <td className="p-2">{row.duration_formatted || '—'}</td>
                        <td className="p-2 font-mono text-xs">{row.ip_address || '—'}</td>
                        <td className="p-2 font-mono text-xs">{row.ipv6_prefix || '—'}</td>
                        <td className="p-2 font-mono text-xs">{row.ipv6_pd || '—'}</td>
                        <td className="p-2">{row.bytes_in_formatted}</td>
                        <td className="p-2">{row.bytes_out_formatted}</td>
                        <td className="p-2 text-xs max-w-[160px] truncate" title={row.disconnect_reason || ''}>
                          {row.disconnect_reason || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {history.length >= historyLimit && (
                <button
                  type="button"
                  onClick={() => {
                    const next = historyLimit + 50;
                    setHistoryLimit(next);
                    loadHistory(next);
                  }}
                  className="mt-4 w-full py-2 text-sm text-[#DC2626] hover:underline"
                >
                  Carregar mais
                </button>
              )}
            </>
          )}
        </div>
      )}

      {subTab === 'fttx' && <ContractOnuTab contractId={contractId} />}

      {showRemoteAccessModal && session?.ip_address && (
        <RemoteAccessModal
          contractId={contractId}
          clientIp={session.ip_address}
          clientName={clientName}
          onClose={() => setShowRemoteAccessModal(false)}
        />
      )}

      {showRadiusLogsModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4">
          <div className="provix-card w-full max-w-4xl max-h-[85vh] flex flex-col bg-[#111] border border-gray-800">
            <div className="flex items-center justify-between mb-4 shrink-0">
              <h3 className="font-medium text-white flex items-center gap-2">
                <ScrollText size={18} className="text-[#DC2626]" />
                Logs RADIUS
                {session?.username ? (
                  <span className="text-gray-400 font-mono text-sm">— {session.username}</span>
                ) : null}
              </h3>
              <button
                type="button"
                onClick={() => setShowRadiusLogsModal(false)}
                className="btn-neutral"
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="overflow-auto flex-1 min-h-0">
              {loadingRadiusLogs ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="animate-spin text-gray-400" />
                </div>
              ) : radiusLogsError && radiusLogs.length === 0 ? (
                <p className="text-red-500 text-center py-8">{radiusLogsError}</p>
              ) : radiusLogs.length === 0 ? (
                <p className="text-gray-500 text-center py-8">
                  Nenhuma tentativa de autenticacao registrada
                </p>
              ) : (
                <>
                  <p className="text-xs text-gray-500 mb-3">
                    Fonte: FreeRADIUS (`radpostauth`)
                    {radiusLogsMode === 'last_accept'
                      ? ' — cliente online: exibindo apenas o ultimo Access-Accept'
                      : ' — diagnostico: Accept/Reject com senha e MAC tentados'}
                  </p>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-700">
                        <th className="px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-gray-400">
                          Data/Hora
                        </th>
                        <th className="px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-gray-400">
                          Usuario
                        </th>
                        <th className="px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-gray-400">
                          Senha
                        </th>
                        <th className="px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-gray-400">
                          MAC
                        </th>
                        <th className="px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-gray-400">
                          Resultado
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {radiusLogs.map((row, idx) => {
                        const reply = String(row.reply || '');
                        const isAccept = /accept/i.test(reply);
                        const isReject = /reject/i.test(reply);
                        const rowColor = isAccept
                          ? 'text-green-500'
                          : isReject
                            ? 'text-red-500'
                            : 'text-gray-300';
                        return (
                          <tr
                            key={`${row.authdate || ''}-${idx}`}
                            className={`border-b border-gray-800 last:border-0 hover:bg-white/5 ${rowColor}`}
                          >
                            <td className={`px-3 py-3 whitespace-nowrap ${rowColor}`}>
                              {formatRadiusAuthDate(row.authdate)}
                            </td>
                            <td className={`px-3 py-3 font-mono text-xs ${rowColor}`}>
                              {row.username || '—'}
                            </td>
                            <td className={`px-3 py-3 font-mono text-xs break-all ${rowColor}`}>
                              {row.pass || '—'}
                            </td>
                            <td className={`px-3 py-3 font-mono text-xs ${rowColor}`}>
                              {row.callingstationid || '—'}
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={
                                  isAccept
                                    ? 'inline-flex px-2 py-0.5 rounded text-xs font-semibold bg-green-500/15 text-green-500'
                                    : isReject
                                      ? 'inline-flex px-2 py-0.5 rounded text-xs font-semibold bg-red-500/15 text-red-500'
                                      : 'text-gray-400 text-xs'
                                }
                              >
                                {reply || '—'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
