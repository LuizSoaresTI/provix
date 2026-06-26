'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { setContractFixedIp } from '@/lib/isp-api';
import { getNasIpPool, getNasIpPoolAvailable } from '@/lib/nas-ip-pool-api';

type Props = {
  contractId: string;
  nasId?: number | string | null;
  ipAddress?: string | null;
  onUpdated: () => void;
};

function apiErrorMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export default function ContractFixedIpSection({ contractId, nasId, ipAddress, onUpdated }: Props) {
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
      setError(apiErrorMessage(e, 'Nao foi possivel carregar o pool de IP fixo deste NAS.'));
    } finally {
      setLoading(false);
    }
  }, [nasId, ipAddress]);

  useEffect(() => {
    loadPoolState();
  }, [loadPoolState]);

  const handleAssign = async () => {
    if (!selectedIp) {
      setError('Selecione um IP disponivel para atribuir.');
      return;
    }
    setActionLoading(true);
    setError('');
    setSuccess('');
    try {
      await setContractFixedIp(contractId, selectedIp);
      setSuccess('IP fixo atribuido com sucesso.');
      onUpdated();
      await loadPoolState();
    } catch (e: unknown) {
      setError(apiErrorMessage(e, 'Nao foi possivel atribuir o IP fixo.'));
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
      setError(apiErrorMessage(e, 'Nao foi possivel remover o IP fixo.'));
    } finally {
      setActionLoading(false);
    }
  };

  const currentIp = ipAddress?.trim() || '';

  return (
    <div className="provix-card text-sm mb-4">
      <h3 className="font-semibold text-base mb-3">IP Fixo</h3>

      {!nasId ? (
        <p className="text-gray-500">
          Associe um NAS a este contrato antes de atribuir IP fixo.
        </p>
      ) : loading ? (
        <span className="flex items-center gap-2 text-gray-500">
          <Loader2 size={16} className="animate-spin" /> Carregando pool...
        </span>
      ) : poolConfigured === false ? (
        <p className="text-gray-500">
          Este NAS ainda nao tem um pool de IP fixo configurado.{' '}
          <Link href={`/rede/nas/${nasId}`} className="text-[#DC2626] underline">
            Configurar pool no NAS
          </Link>
        </p>
      ) : (
        <>
          {currentIp ? (
            <div className="space-y-3">
              <div>
                <span className="provix-label block">IP fixo atual</span>
                <span className="provix-value font-mono">{currentIp}</span>
              </div>
              <button
                type="button"
                onClick={handleRemove}
                disabled={actionLoading}
                className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
              >
                {actionLoading ? 'Removendo...' : 'Remover IP Fixo'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="provix-label block mb-1">IP disponivel</label>
                <select
                  value={selectedIp}
                  onChange={(e) => setSelectedIp(e.target.value)}
                  className="w-full max-w-xs px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono text-sm"
                >
                  {availableIps.length === 0 ? (
                    <option value="">Nenhum IP disponivel</option>
                  ) : (
                    availableIps.map((ip) => (
                      <option key={ip} value={ip}>{ip}</option>
                    ))
                  )}
                </select>
              </div>
              <button
                type="button"
                onClick={handleAssign}
                disabled={actionLoading || !selectedIp || availableIps.length === 0}
                className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2"
              >
                {actionLoading && <Loader2 size={14} className="animate-spin" />}
                Atribuir
              </button>
            </div>
          )}
        </>
      )}

      {error && (
        <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>
      )}
      {success && (
        <p className="mt-3 text-sm text-green-600 dark:text-green-400">{success}</p>
      )}
    </div>
  );
}
