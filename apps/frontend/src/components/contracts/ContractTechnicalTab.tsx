'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RefreshCw, X } from 'lucide-react';
import {
  IoArrowDownOutline,
  IoArrowUpOutline,
  IoCheckmarkOutline,
  IoCopyOutline,
  IoDocumentTextOutline,
  IoHardwareChipOutline,
  IoKeyOutline,
  IoPulseOutline,
  IoRadioOutline,
  IoRefreshOutline,
  IoSyncOutline,
  IoTerminalOutline,
  IoTimeOutline,
  IoUnlinkOutline,
  IoWarningOutline,
  IoWifiOutline,
} from 'react-icons/io5';
import {
  getPppoeSession,
  getPppoeHistory,
  syncPppoeLogs,
  getRadiusLogs,
  unbindRadiusMac,
  restartPppoeSession,
  resetRadiusCredential,
} from '@/lib/isp-api';
import ContractOnuTab from './ContractOnuTab';
import ContractTr069Panel from './ContractTr069Panel';
import ContractFixedIpSection from './ContractFixedIpSection';
import RemoteAccessModal from './RemoteAccessModal';
import { useToast } from '@/components/ui/Toast';

type SubTab = 'conexao' | 'logs' | 'fttx' | 'wifi';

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

function buildSmoothLine(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function getConnectionBadge(contractStatus: string, online: boolean) {
  if (contractStatus === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-rose-600 dark:text-rose-400">
        <span className="h-2 w-2 rounded-full bg-rose-500" />
        CANCELADO
      </span>
    );
  }
  if (online && contractStatus === 'suspended') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-amber-600 dark:text-amber-400">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
        SUSPENSO
      </span>
    );
  }
  if (online) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-emerald-600 dark:text-emerald-400">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        ONLINE
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-rose-600 dark:text-rose-400">
      <span className="h-2 w-2 rounded-full bg-rose-500" />
      OFFLINE
      {contractStatus === 'suspended' ? (
        <span className="text-[11px] font-medium text-amber-600">(contrato suspenso)</span>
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
  const [historyLimit, setHistoryLimit] = useState(50);
  const [sessionError, setSessionError] = useState('');
  const [showRemoteAccessModal, setShowRemoteAccessModal] = useState(false);
  const [showRadiusLogsModal, setShowRadiusLogsModal] = useState(false);
  const [radiusLogs, setRadiusLogs] = useState<RadiusAuthLog[]>([]);
  const [loadingRadiusLogs, setLoadingRadiusLogs] = useState(false);
  const [radiusLogsError, setRadiusLogsError] = useState('');
  const [unbindingMac, setUnbindingMac] = useState(false);
  const [restartingSession, setRestartingSession] = useState(false);
  const [resettingRadius, setResettingRadius] = useState(false);
  const [trafficRates, setTrafficRates] = useState({ downloadBps: 0, uploadBps: 0 });
  const [trafficSamples, setTrafficSamples] = useState<Array<{ dl: number; ul: number }>>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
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
        const liveDl = Number(data.download_bps ?? 0);
        const liveUl = Number(data.upload_bps ?? 0);
        setTrafficSamples((prev) => {
          const dlVal = liveDl > 0 ? liveDl : trafficRates.downloadBps;
          const ulVal = liveUl > 0 ? liveUl : trafficRates.uploadBps;
          return [...prev, { dl: dlVal, ul: ulVal }].slice(-20);
        });
        trafficSampleRef.current = {
          bytesIn: Number(data.bytes_in || 0),
          bytesOut: Number(data.bytes_out || 0),
          at: now,
        };
      } else {
        trafficSampleRef.current = null;
        setTrafficRates({ downloadBps: 0, uploadBps: 0 });
        setTrafficSamples([]);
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

  const handleRefreshHistory = async () => {
    await loadHistory(historyLimit);
  };

  const isRadiusNas = session?.nas_type === 'radius_nas';
  const historyNasName = session?.nas_name || null;

  const loadRadiusLogs = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoadingRadiusLogs(true);
        setRadiusLogsError('');
      }
      try {
        const { data } = await getRadiusLogs(contractId, 100);
        setRadiusLogs(Array.isArray(data?.logs) ? data.logs : []);
        if (data?.applicable === false && data?.message) {
          setRadiusLogsError(data.message);
        }
      } catch (e: any) {
        setRadiusLogsError(e.response?.data?.message || 'Erro ao carregar logs RADIUS');
      } finally {
        if (!silent) setLoadingRadiusLogs(false);
      }
    },
    [contractId],
  );

  const openRadiusLogs = () => {
    setShowRadiusLogsModal(true);
    setRadiusLogs([]);
  };

  useEffect(() => {
    if (!showRadiusLogsModal) return;
    let cancelled = false;
    const tick = async (silent: boolean) => {
      if (cancelled) return;
      await loadRadiusLogs(silent);
    };
    void tick(false);
    const id = setInterval(() => void tick(true), 3000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [showRadiusLogsModal, loadRadiusLogs]);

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
        'Encerrar a sessao PPPoE atual? A conexao do cliente sera derrubada. O equipamento deve reconectar sozinho em instantes, com a mesma senha.',
      )
    ) {
      return;
    }
    setRestartingSession(true);
    try {
      const { data } = await restartPppoeSession(contractId);
      if (data?.success) {
        toast.success(data.message || 'Sessao encerrada. Aguardando reconexao...');
        trafficSampleRef.current = null;
        await loadSession();
        window.setTimeout(() => {
          loadSession();
        }, 4000);
      } else {
        toast.error(data?.message || 'Nao foi possivel encerrar a sessao');
      }
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Erro ao encerrar sessao');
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
    { id: 'conexao' as const, label: 'Conexão', icon: IoPulseOutline },
    { id: 'logs' as const, label: 'Logs de Conexão', icon: IoTimeOutline },
    { id: 'fttx' as const, label: 'FTTx / ONU', icon: IoWifiOutline },
    { id: 'wifi' as const, label: 'Wi-Fi', icon: IoRadioOutline },
  ];

  const isSuspended = session?.contract_status === 'suspended';
  const showSessionDetails =
    session?.online || (session?.nas_type === 'radius_nas' && !!session?.bound_mac);

  const copyText = async (key: string, value?: string | null) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      toast.error('Não foi possível copiar');
    }
  };

  const currentDownloadBps = session?.download_bps ?? trafficRates.downloadBps ?? 0;
  const currentUploadBps = session?.upload_bps ?? trafficRates.uploadBps ?? 0;

  const liveChart = useMemo(() => {
    const w = 420;
    const h = 92;
    const padX = 6;
    const padY = 10;
    const series =
      trafficSamples.length >= 2
        ? trafficSamples
        : [
            { dl: currentDownloadBps, ul: currentUploadBps },
            { dl: currentDownloadBps, ul: currentUploadBps },
          ];
    const maxVal = Math.max(1024, ...series.map((s) => Math.max(s.dl, s.ul)));
    const stepX = (w - padX * 2) / Math.max(series.length - 1, 1);
    const dlPts = series.map((s, i) => ({
      x: padX + i * stepX,
      y: h - padY - (s.dl / maxVal) * (h - padY * 2),
    }));
    const ulPts = series.map((s, i) => ({
      x: padX + i * stepX,
      y: h - padY - (s.ul / maxVal) * (h - padY * 2),
    }));
    const dlPath = buildSmoothLine(dlPts);
    const ulPath = buildSmoothLine(ulPts);
    const dlArea = `${dlPath} L ${dlPts[dlPts.length - 1].x.toFixed(1)} ${h} L ${dlPts[0].x.toFixed(1)} ${h} Z`;
    return { w, h, dlPath, ulPath, dlArea };
  }, [trafficSamples, currentDownloadBps, currentUploadBps]);

  const ipTypeLabel = (() => {
    const activeIp = session?.ip_address || '';
    if (ipAddress && activeIp && ipAddress.trim() === activeIp.trim()) return 'IP Fixo';
    if (activeIp.startsWith('100.')) return 'IP Dinâmico (CGNAT)';
    return activeIp ? 'IP Dinâmico' : '—';
  })();

  return (
    <div className="space-y-4">
      {/* Sub-abas técnicas (Conexão, Logs de Conexão, FTTx / ONU, Wi-Fi) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#111215] text-white shadow-sm dark:bg-white dark:text-[#111215]'
                  : 'border border-black/[0.06] bg-white text-gray-600 hover:bg-[#F5F6F8] hover:text-gray-900 dark:border-white/[0.08] dark:bg-[#15171C] dark:text-white/65 dark:hover:bg-white/[0.07] dark:hover:text-white'
              }`}
            >
              <Icon size={14} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'conexao' && (
        <div className="space-y-4">
          {/* Card IP Fixo */}
          <ContractFixedIpSection
            contractId={contractId}
            nasId={nasId}
            ipAddress={ipAddress}
            onUpdated={() => onContractUpdated?.()}
          />

          {/* Faixa de Status da Sessão */}
          <div className="rounded-[20px] border border-black/[0.06] bg-white px-5 py-3.5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {loadingSession && !session ? (
                <span className="flex items-center gap-2 text-xs text-gray-500">
                  <IoSyncOutline size={15} className="animate-spin" />
                  Consultando Mikrotik...
                </span>
              ) : session ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {getConnectionBadge(session.contract_status, session.online)}
                  <span className="text-gray-300 dark:text-white/20">•</span>
                  <span className="font-mono font-bold text-gray-900 dark:text-white">
                    {session.username}
                  </span>
                  {session.nas_name && (
                    <>
                      <span className="text-gray-300 dark:text-white/20">•</span>
                      <span className="font-medium text-gray-500 dark:text-white/55">
                        {session.nas_name}
                      </span>
                    </>
                  )}
                  {session.nas_type === 'radius_nas' && (
                    <button
                      type="button"
                      onClick={openRadiusLogs}
                      className="ml-1 inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-[#F9FAFB] px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-100 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/80"
                      title="Logs de autenticação RADIUS"
                    >
                      <IoDocumentTextOutline size={13} />
                      <span>Logs RADIUS</span>
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-xs text-gray-500">Sem dados de sessão</span>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {isRadiusNas && (
                  <button
                    type="button"
                    onClick={handleResetRadius}
                    disabled={resettingRadius || loadingSession}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300"
                    title="Regrava login, senha e banda no RADIUS a partir do contrato (não desconecta a sessão)"
                  >
                    {resettingRadius ? (
                      <IoSyncOutline size={13} className="animate-spin" />
                    ) : (
                      <IoKeyOutline size={13} />
                    )}
                    <span>Resetar Radius</span>
                  </button>
                )}

                {session?.online && (isRadiusNas || session?.nas_type === 'mikrotik_api') && (
                  <button
                    type="button"
                    onClick={handleRestartSession}
                    disabled={restartingSession || loadingSession}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-400"
                    title="Derruba a sessão PPPoE ativa. O cliente reconecta com o mesmo login e senha."
                  >
                    {restartingSession ? (
                      <IoSyncOutline size={13} className="animate-spin" />
                    ) : (
                      <IoWarningOutline size={13} />
                    )}
                    <span>{isRadiusNas ? 'Reiniciar Sessão' : 'Encerrar Sessão'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={loadSession}
                  disabled={loadingSession}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
                >
                  <IoRefreshOutline size={13} className={loadingSession ? 'animate-spin' : ''} />
                  <span>Atualizar</span>
                </button>
              </div>
            </div>

            {sessionError && (
              <p className="mt-2.5 text-xs font-medium text-rose-600">{sessionError}</p>
            )}
          </div>

          {showSessionDetails ? (
            <>
              {/* Linha 1: 3 Cards Bento (Endereçamento IP | Serviço & Interface PPPoE | Identificação do Dispositivo) */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {/* Card 1: Endereçamento IP */}
                <div className="rounded-[20px] border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
                  <h4 className="mb-4 flex items-center gap-2 text-[13.5px] font-bold text-gray-900 dark:text-white">
                    <IoHardwareChipOutline size={16} className="text-gray-700 dark:text-white/80" />
                    <span>Endereçamento IP</span>
                  </h4>

                  <div className="space-y-3">
                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        IP atribuído
                      </span>
                      <div className="mt-0.5 flex items-center gap-2">
                        {session.online && session.ip_address ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setShowRemoteAccessModal(true)}
                              title="Clique para acessar o equipamento remotamente"
                              className="font-mono text-[13px] font-bold text-gray-900 underline decoration-black/20 underline-offset-2 transition-colors hover:text-primary-ink dark:text-white dark:decoration-white/25"
                            >
                              {session.ip_address}
                            </button>
                            <button
                              type="button"
                              onClick={() => void copyText('ip', session.ip_address)}
                              className="text-gray-400 hover:text-gray-800 dark:hover:text-white"
                              title="Copiar IP"
                            >
                              {copiedKey === 'ip' ? (
                                <IoCheckmarkOutline size={13} className="text-emerald-600" />
                              ) : (
                                <IoCopyOutline size={13} />
                              )}
                            </button>
                          </>
                        ) : (
                          <span className="font-mono text-[13px] text-gray-500">—</span>
                        )}
                      </div>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        IPv6 Prefix
                      </span>
                      <span className="mt-0.5 block break-all font-mono text-xs font-semibold text-gray-900 dark:text-white">
                        {session.ipv6_prefix || session.ipv6_address || '—'}
                      </span>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        IPv6 PD
                      </span>
                      <span className="mt-0.5 block break-all font-mono text-xs font-semibold text-gray-900 dark:text-white">
                        {session.ipv6_pd || '—'}
                      </span>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Tipo
                      </span>
                      <span className="mt-0.5 block text-xs font-semibold text-gray-900 dark:text-white">
                        {ipTypeLabel}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card 2: Serviço & Interface PPPoE */}
                <div className="rounded-[20px] border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
                  <h4 className="mb-4 flex items-center gap-2 text-[13.5px] font-bold text-gray-900 dark:text-white">
                    <IoTerminalOutline size={16} className="text-gray-700 dark:text-white/80" />
                    <span>Serviço &amp; Interface PPPoE</span>
                  </h4>

                  <div className="space-y-3">
                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Interface PPPoE
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-xs font-semibold text-gray-900 dark:text-white">
                        {session.interface_name ||
                          session.interface ||
                          session.pppoe_server_interface ||
                          '—'}
                      </span>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Serviço PPPoE
                      </span>
                      <span className="mt-0.5 block text-xs font-semibold text-gray-900 dark:text-white">
                        {session.service || 'pppoe'}
                      </span>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Perfil
                      </span>
                      <span
                        className={`mt-0.5 block text-xs font-semibold ${
                          isSuspended
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-gray-900 dark:text-white'
                        }`}
                      >
                        {session.profile || (isSuspended ? 'suspenso' : '—')}
                      </span>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Servidor NAS
                      </span>
                      <span className="mt-0.5 block text-xs font-semibold text-gray-900 dark:text-white">
                        {session.nas_name || '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card 3: Identificação do Dispositivo */}
                <div className="rounded-[20px] border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
                  <h4 className="mb-4 flex items-center gap-2 text-[13.5px] font-bold text-gray-900 dark:text-white">
                    <IoRadioOutline size={16} className="text-gray-700 dark:text-white/80" />
                    <span>Identificação do Dispositivo</span>
                  </h4>

                  <div className="space-y-3">
                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Caller-ID (MAC)
                      </span>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-gray-900 dark:text-white">
                          {session.caller_id || session.bound_mac || '—'}
                        </span>
                        {(session.caller_id || session.bound_mac) && (
                          <button
                            type="button"
                            onClick={() =>
                              void copyText('mac', session.caller_id || session.bound_mac)
                            }
                            className="text-gray-400 hover:text-gray-800 dark:hover:text-white"
                            title="Copiar MAC"
                          >
                            {copiedKey === 'mac' ? (
                              <IoCheckmarkOutline size={13} className="text-emerald-600" />
                            ) : (
                              <IoCopyOutline size={13} />
                            )}
                          </button>
                        )}
                        {session.nas_type === 'radius_nas' &&
                          (session.bound_mac || session.caller_id) && (
                            <button
                              type="button"
                              onClick={handleUnbindMac}
                              disabled={unbindingMac}
                              className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-gray-700 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/80"
                              title="Remove o MAC travado no FreeRADIUS (radcheck)"
                            >
                              {unbindingMac ? (
                                <IoSyncOutline size={11} className="animate-spin" />
                              ) : (
                                <IoUnlinkOutline size={11} />
                              )}
                              <span>Remover MAC</span>
                            </button>
                          )}
                      </div>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Fabricante Provável
                      </span>
                      <span className="mt-0.5 block text-xs font-semibold text-gray-900 dark:text-white">
                        {session.mac_vendor || '—'}
                      </span>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Autenticação
                      </span>
                      <span className="mt-0.5 block text-xs font-semibold text-gray-900 dark:text-white">
                        {session.nas_type === 'radius_nas' ? 'RADIUS / PPPoE' : 'CHAP / PPPoE'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Linha 2: Uptime & Estabilidade (4 cols) + Tráfego em Tempo Real (8 cols) */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Uptime & Estabilidade */}
                <div className="rounded-[20px] border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] lg:col-span-4">
                  <h4 className="mb-4 flex items-center gap-2 text-[13.5px] font-bold text-gray-900 dark:text-white">
                    <IoTimeOutline size={16} className="text-gray-700 dark:text-white/80" />
                    <span>Uptime &amp; Estabilidade</span>
                  </h4>

                  <div className="space-y-3">
                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Uptime
                      </span>
                      <span className="mt-0.5 block text-[13px] font-bold tabular-nums text-gray-900 dark:text-white">
                        {session.uptime || '—'}
                      </span>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Status da Sessão
                      </span>
                      <span className="mt-0.5 block text-xs font-semibold text-gray-900 dark:text-white">
                        {session.online
                          ? isSuspended
                            ? 'Conectado em perfil suspenso'
                            : 'Conexão Estável • Ativa'
                          : 'Desconectado'}
                      </span>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Consumo Acumulado (Sessão)
                      </span>
                      <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums text-gray-900 dark:text-white">
                        <span className="text-emerald-600 dark:text-emerald-400">
                          ↓ {formatBytesDisplay(session.bytes_in || 0)}
                        </span>
                        <span className="text-blue-600 dark:text-blue-400">
                          ↑ {formatBytesDisplay(session.bytes_out || 0)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Tráfego em Tempo Real */}
                <div className="rounded-[20px] border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] lg:col-span-8">
                  <h4 className="mb-4 flex items-center gap-2 text-[13.5px] font-bold text-gray-900 dark:text-white">
                    <IoPulseOutline size={16} className="text-gray-700 dark:text-white/80" />
                    <span>Tráfego em Tempo Real</span>
                  </h4>

                  <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-12">
                    <div className="space-y-3.5 sm:col-span-4">
                      <div>
                        <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                          Download
                        </span>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white">
                            <IoArrowDownOutline size={12} />
                          </span>
                          <span className="text-[18px] font-bold tracking-tight tabular-nums text-gray-900 dark:text-white">
                            {formatBitsPerSecond(currentDownloadBps)}
                          </span>
                        </div>
                      </div>

                      <div>
                        <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                          Upload
                        </span>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-white">
                            <IoArrowUpOutline size={12} />
                          </span>
                          <span className="text-[18px] font-bold tracking-tight tabular-nums text-gray-900 dark:text-white">
                            {formatBitsPerSecond(currentUploadBps)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="sm:col-span-8">
                      <div className="rounded-2xl border border-black/[0.05] bg-[#FAFBFD] p-3 dark:border-white/[0.06] dark:bg-white/[0.02]">
                        <svg
                          viewBox={`0 0 ${liveChart.w} ${liveChart.h}`}
                          className="h-[92px] w-full overflow-visible"
                          preserveAspectRatio="none"
                        >
                          <defs>
                            <linearGradient id="liveDlFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                              <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                            </linearGradient>
                          </defs>
                          {[0.25, 0.5, 0.75].map((r) => (
                            <line
                              key={r}
                              x1="0"
                              x2={liveChart.w}
                              y1={liveChart.h * r}
                              y2={liveChart.h * r}
                              stroke="currentColor"
                              className="text-black/[0.05] dark:text-white/[0.06]"
                              strokeWidth="1"
                            />
                          ))}
                          <path d={liveChart.dlArea} fill="url(#liveDlFill)" />
                          <path
                            d={liveChart.dlPath}
                            fill="none"
                            stroke="#10B981"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                          <path
                            d={liveChart.ulPath}
                            fill="none"
                            stroke="#3B82F6"
                            strokeWidth="1.75"
                            strokeLinecap="round"
                          />
                        </svg>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {isSuspended && session.message && !session.online && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
                  {session.message}
                </div>
              )}
            </>
          ) : (
            <div className="rounded-[20px] border border-black/[0.06] bg-white p-6 text-xs text-gray-500 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] dark:text-white/55">
              <p className="font-medium text-gray-700 dark:text-white/80">
                {session?.message ||
                  session?.error ||
                  'Cliente não possui sessão PPPoE ativa no momento.'}
              </p>
              <div className="mt-3 flex flex-wrap gap-6">
                {session?.username && (
                  <span>
                    Login PPPoE:{' '}
                    <strong className="font-mono text-gray-900 dark:text-white">
                      {session.username}
                    </strong>
                  </span>
                )}
                {session?.nas_name && (
                  <span>
                    NAS: <strong className="text-gray-900 dark:text-white">{session.nas_name}</strong>
                  </span>
                )}
              </div>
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
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing || loadingHistory}
                className="btn-neutral disabled:opacity-50"
              >
                <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
                Sincronizar
              </button>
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

      {subTab === 'wifi' && <ContractTr069Panel contractId={contractId} />}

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
                <IoDocumentTextOutline size={18} className="text-primary-ink" />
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
                  Nenhuma tentativa no momento
                </p>
              ) : (
                <>
                  <p className="text-xs text-gray-500 mb-3">
                    Ao vivo — so pedidos dos ultimos 5 minutos. Sem pedido agora, a lista fica vazia.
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
