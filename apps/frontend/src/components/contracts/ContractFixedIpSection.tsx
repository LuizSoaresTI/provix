'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { IoGitNetworkOutline, IoOpenOutline, IoSyncOutline } from 'react-icons/io5';
import { setContractFixedIp } from '@/lib/isp-api';
import { getNasIpPool, getNasIpPoolAvailable } from '@/lib/nas-ip-pool-api';

type Props = {
  contractId: string;
  nasId?: number | string | null;
  ipAddress?: string | null;
  onUpdated: () => void;
};

function apiErrorMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
    ?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export default function ContractFixedIpSection({
  contractId,
  nasId,
  ipAddress,
  onUpdated,
}: Props) {
  const [poolConfigured, setPoolConfigured] = useState<boolean | null>(null);
  const [availableIps, setAvailableIps] = useState<string[]>([]);
  const [selectedIp, setSelectedIp] = useState('');
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadPoolState = useCallback(async () => {
    if (!nasId) {
      setPoolConfigured(null);
      setAvailableIps([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data: summary } = await getNasIpPool(String(nasId));
      const configured = !!(summary.fixed_ip_range_start && summary.fixed_ip_range_end);
      setPoolConfigured(configured);
      if (configured) {
        const { data: avail } = await getNasIpPoolAvailable(String(nasId));
        const ips = [...(avail.ips || [])];
        const current = ipAddress?.trim();
        if (current && !ips.includes(current)) {
          ips.unshift(current);
        }
        setAvailableIps(ips);
        setSelectedIp(current || ips[0] || '');
      } else {
        setAvailableIps([]);
        setSelectedIp('');
      }
    } catch (e: unknown) {
      setPoolConfigured(false);
      setError(apiErrorMessage(e, 'Não foi possível carregar o pool de IP fixo deste NAS.'));
    } finally {
      setLoading(false);
    }
  }, [nasId, ipAddress]);

  useEffect(() => {
    loadPoolState();
  }, [loadPoolState]);

  const handleAssign = async () => {
    if (!selectedIp) {
      setError('Selecione um IP disponível para atribuir.');
      return;
    }
    setActionLoading(true);
    setError('');
    setSuccess('');
    try {
      await setContractFixedIp(contractId, selectedIp);
      setSuccess('IP fixo atribuído com sucesso.');
      onUpdated();
      await loadPoolState();
    } catch (e: unknown) {
      setError(apiErrorMessage(e, 'Não foi possível atribuir o IP fixo.'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleRemove = async () => {
    if (!confirm('Remover o IP fixo deste contrato?')) return;
    setActionLoading(true);
    setError('');
    setSuccess('');
    try {
      await setContractFixedIp(contractId, null);
      setSuccess('IP fixo removido com sucesso.');
      onUpdated();
      await loadPoolState();
    } catch (e: unknown) {
      setError(apiErrorMessage(e, 'Não foi possível remover o IP fixo.'));
    } finally {
      setActionLoading(false);
    }
  };

  const currentIp = ipAddress?.trim() || '';

  return (
    <div className="rounded-[20px] border border-black/[0.06] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-[#F5F6F8] text-gray-800 dark:bg-white/[0.06] dark:text-white">
            <IoGitNetworkOutline size={18} />
          </div>
          <div className="min-w-0">
            <h3 className="text-[13.5px] font-bold text-gray-900 dark:text-white">IP Fixo</h3>
            {!nasId ? (
              <p className="text-xs text-gray-500 dark:text-white/50">
                Associe um NAS a este contrato antes de atribuir IP fixo.
              </p>
            ) : loading ? (
              <p className="flex items-center gap-1.5 text-xs text-gray-400">
                <IoSyncOutline size={13} className="animate-spin" />
                Carregando pool de IP fixo...
              </p>
            ) : poolConfigured === false ? (
              <p className="text-xs text-gray-500 dark:text-white/50">
                Este NAS ainda não tem um pool de IP fixo configurado.
              </p>
            ) : currentIp ? (
              <p className="text-xs text-gray-500 dark:text-white/50">
                IP fixo atribuído:{' '}
                <span className="font-mono font-semibold text-gray-900 dark:text-white">
                  {currentIp}
                </span>
              </p>
            ) : (
              <p className="text-xs text-gray-500 dark:text-white/50">
                Selecione um IP disponível no pool do NAS para fixar neste contrato.
              </p>
            )}
          </div>
        </div>

        {/* Ação à direita */}
        <div className="flex flex-wrap items-center gap-2">
          {nasId && !loading && poolConfigured === false && (
            <Link
              href={`/rede/nas/${nasId}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-4 py-1.5 text-xs font-semibold text-gray-800 transition-colors hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.05] dark:text-white/90 dark:hover:bg-white/[0.1]"
            >
              <span>Configurar pool no NAS</span>
              <IoOpenOutline size={13} />
            </Link>
          )}

          {nasId && !loading && poolConfigured && currentIp && (
            <button
              type="button"
              onClick={handleRemove}
              disabled={actionLoading}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-400"
            >
              {actionLoading ? 'Removendo...' : 'Remover IP Fixo'}
            </button>
          )}

          {nasId && !loading && poolConfigured && !currentIp && (
            <>
              <select
                value={selectedIp}
                onChange={(e) => setSelectedIp(e.target.value)}
                className="rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 font-mono text-xs text-gray-900 outline-none focus:border-black/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
              >
                {availableIps.length === 0 ? (
                  <option value="">Nenhum IP disponível</option>
                ) : (
                  availableIps.map((ip) => (
                    <option key={ip} value={ip}>
                      {ip}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                onClick={handleAssign}
                disabled={actionLoading || !selectedIp || availableIps.length === 0}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#111215] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
              >
                {actionLoading && <IoSyncOutline size={13} className="animate-spin" />}
                <span>Atribuir</span>
              </button>
            </>
          )}
        </div>
      </div>

      {error && <p className="mt-2.5 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      {success && (
        <p className="mt-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
          {success}
        </p>
      )}
    </div>
  );
}
