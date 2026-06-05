'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, Radio } from 'lucide-react';
import { getPppoeSession, getPppoeHistory, syncPppoeLogs } from '@/lib/isp-api';

type SubTab = 'conexao' | 'logs' | 'fttx';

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

function getConnectionBadge(contractStatus: string, online: boolean) {
  if (contractStatus === 'suspended') {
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
    </span>
  );
}

export default function ContractTechnicalTab({ contractId }: { contractId: string }) {
  const [subTab, setSubTab] = useState<SubTab>('conexao');
  const [session, setSession] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loadingSession, setLoadingSession] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(50);
  const [sessionError, setSessionError] = useState('');

  const loadSession = useCallback(async () => {
    setLoadingSession(true);
    setSessionError('');
    try {
      const { data } = await getPppoeSession(contractId);
      setSession(data);
    } catch (e: any) {
      setSessionError(e.response?.data?.message || 'Erro ao consultar sessão');
      setSession(null);
    } finally {
      setLoadingSession(false);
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
    if (subTab === 'logs') loadHistory();
  }, [subTab, loadHistory]);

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
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao sincronizar logs');
    } finally {
      setSyncing(false);
    }
  };

  const subTabs: { id: SubTab; label: string }[] = [
    { id: 'conexao', label: 'Conexão' },
    { id: 'logs', label: 'Logs de Conexão' },
    { id: 'fttx', label: 'FTTx / ONU' },
  ];

  const isSuspended = session?.contract_status === 'suspended';
  const showSessionDetails = session?.online || isSuspended;

  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700">
        {subTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              subTab === t.id
                ? 'border-[#DC2626] text-[#DC2626]'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'conexao' && (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5 text-sm">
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
              </span>
            ) : (
              <span className="text-gray-500">Sem dados de sessão</span>
            )}
            <button
              type="button"
              onClick={loadSession}
              disabled={loadingSession}
              className="flex items-center gap-1 px-3 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
            >
              <RefreshCw size={14} className={loadingSession ? 'animate-spin' : ''} />
              Atualizar
            </button>
          </div>

          {sessionError && <p className="text-red-500 mb-3">{sessionError}</p>}

          {showSessionDetails ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><span className="text-gray-500 block">IP atribuído</span><span className="font-mono">{session.ip_address || '—'}</span></div>
              <div><span className="text-gray-500 block">Uptime</span><span>{session.uptime || (isSuspended && !session.online ? '—' : '—')}</span></div>
              <div><span className="text-gray-500 block">Interface / Caller-ID</span><span className="font-mono text-xs">{session.interface || '—'}</span></div>
              <div><span className="text-gray-500 block">Serviço PPPoE</span><span>{session.service || '—'}</span></div>
              <div>
                <span className="text-gray-500 block">Perfil</span>
                <span className={isSuspended ? 'text-[#F97316] font-medium' : ''}>{session.profile || (isSuspended ? 'suspenso' : '—')}</span>
              </div>
              <div><span className="text-gray-500 block">NAS</span><span>{session.nas_name || '—'}</span></div>
              {session.online && (
                <div className="md:col-span-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                  <span className="text-gray-500 block mb-1">Consumo</span>
                  <div className="flex gap-6">
                    <span>↓ Download: <strong>{formatBytesDisplay(session.bytes_in || 0)}</strong></span>
                    <span>↑ Upload: <strong>{formatBytesDisplay(session.bytes_out || 0)}</strong></span>
                  </div>
                </div>
              )}
              {isSuspended && session.message && !session.online && (
                <div className="md:col-span-2 text-xs text-orange-600 dark:text-orange-400">{session.message}</div>
              )}
            </div>
          ) : (
            <p className="text-gray-500">
              {session?.message || session?.error || 'Cliente não possui sessão PPPoE ativa no momento.'}
            </p>
          )}
        </div>
      )}

      {subTab === 'logs' && (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5 text-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-medium">Histórico de conexões</h3>
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing || loadingHistory}
              className="flex items-center gap-1 px-3 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
            >
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              Sincronizar
            </button>
          </div>

          {loadingHistory ? (
            <div className="flex justify-center py-8"><Loader2 className="animate-spin text-gray-400" /></div>
          ) : history.length === 0 ? (
            <p className="text-gray-500 text-center py-6">
              Nenhuma sessão registrada. Suspenda/reative o contrato ou sincronize logs do Mikrotik.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-700 text-left text-gray-500">
                      <th className="p-2">Conexão</th>
                      <th className="p-2">Desconexão</th>
                      <th className="p-2">Duração</th>
                      <th className="p-2">IP</th>
                      <th className="p-2">Download</th>
                      <th className="p-2">Upload</th>
                      <th className="p-2">Motivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((row: any) => (
                      <tr
                        key={row.id}
                        className={`border-b border-gray-100 dark:border-gray-800 last:border-0 ${row.is_active ? 'bg-orange-50/50 dark:bg-orange-950/20' : ''}`}
                      >
                        <td className="p-2 whitespace-nowrap">
                          {row.connected_at ? new Date(row.connected_at).toLocaleString('pt-BR') : '—'}
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          {row.disconnect_display || (row.disconnected_at ? new Date(row.disconnected_at).toLocaleString('pt-BR') : 'Ativa')}
                        </td>
                        <td className="p-2">{row.duration_formatted || '—'}</td>
                        <td className="p-2 font-mono text-xs">{row.ip_address || '—'}</td>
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

      {subTab === 'fttx' && (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-10 text-center">
          <Radio className="mx-auto mb-4 text-gray-400" size={40} />
          <h3 className="font-semibold text-lg mb-2">Integração OLT</h3>
          <p className="text-gray-500 text-sm max-w-md mx-auto">
            A integração com OLT ainda não está disponível nesta versão do Provix.
          </p>
          <p className="text-gray-400 text-xs mt-3">Em breve: Huawei · ZTE · Datacom · Intelbras</p>
        </div>
      )}
    </div>
  );
}
