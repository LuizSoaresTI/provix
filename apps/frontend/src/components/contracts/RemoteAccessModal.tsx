'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  createNatAccess,
  getRemoteAccessData,
  removeNatAccess,
} from '@/lib/isp-api';

type Props = {
  contractId: string;
  clientIp: string;
  clientName?: string;
  onClose: () => void;
};

type Step = 'choose' | 'nat-config' | 'nat-active';

type NatResult = {
  access_url: string;
  comment: string;
  expires_in_minutes: number;
  device_type_label?: string;
  device_port?: number;
};

export default function RemoteAccessModal({ contractId, clientIp, clientName, onClose }: Props) {
  const [step, setStep] = useState<Step>('choose');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [accessData, setAccessData] = useState<any>(null);
  const [duration, setDuration] = useState(30);
  const [natResult, setNatResult] = useState<NatResult | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const natCommentRef = useRef<string | null>(null);
  const closedRef = useRef(false);

  const cleanupNat = useCallback(async () => {
    if (!natCommentRef.current) return;
    const comment = natCommentRef.current;
    natCommentRef.current = null;
    try {
      await removeNatAccess(contractId, comment);
    } catch {
      /* ignore */
    }
  }, [contractId]);

  const handleClose = useCallback(async () => {
    if (closedRef.current) return;
    closedRef.current = true;
    await cleanupNat();
    onClose();
  }, [cleanupNat, onClose]);

  useEffect(() => {
    getRemoteAccessData(contractId)
      .then((r) => setAccessData(r.data))
      .catch(() => setAccessData(null))
      .finally(() => setLoading(false));
  }, [contractId]);

  useEffect(() => {
    return () => {
      if (natCommentRef.current) {
        removeNatAccess(contractId, natCommentRef.current).catch(() => {});
      }
    };
  }, [contractId]);

  useEffect(() => {
    if (step !== 'nat-active' || secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(timer);
          alert('Tempo de acesso remoto expirado.');
          handleClose();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [step, secondsLeft, handleClose]);

  const deviceLabel = accessData?.device_type_label || 'Nao configurado';
  const devicePort = accessData?.device_port || 80;

  const openSameNetwork = () => {
    window.open(`http://${clientIp}:${devicePort}`, '_blank', 'noopener,noreferrer');
    handleClose();
  };

  const handleCreateNat = async () => {
    setCreating(true);
    try {
      const { data } = await createNatAccess(contractId, {
        client_ip: clientIp,
        duration_minutes: duration,
      });
      natCommentRef.current = data.comment;
      setNatResult(data);
      setSecondsLeft((data.expires_in_minutes || duration) * 60);
      setStep('nat-active');
      window.open(data.access_url, '_blank', 'noopener,noreferrer');
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao criar acesso remoto');
    } finally {
      setCreating(false);
    }
  };

  const formatCountdown = (total: number) => {
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-md w-full border border-gray-200 dark:border-gray-800 shadow-xl">
        <h3 className="text-lg font-semibold mb-1">
          Acessar Equipamento{clientName ? ` — ${clientName}` : ''}
        </h3>

        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="animate-spin text-gray-400" />
          </div>
        ) : (
          <>
            <p className="text-sm text-gray-500 mb-4">
              IP do cliente: <span className="font-mono text-gray-800 dark:text-gray-200">{clientIp}</span>
              <br />
              Equipamento: {deviceLabel} (porta {devicePort})
            </p>

            {!accessData?.device_type && (
              <p className="text-sm text-amber-600 dark:text-amber-400 mb-4">
                Configure o tipo de equipamento na aba Servico antes de acessar remotamente.
              </p>
            )}

            {step === 'choose' && (
              <>
                <p className="text-sm mb-4">Voce esta na mesma rede que o cliente?</p>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={openSameNetwork}
                    disabled={!accessData?.device_type}
                    className="w-full py-2.5 px-4 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm disabled:opacity-50"
                  >
                    Sim, estou na mesma rede
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep('nat-config')}
                    disabled={!accessData?.has_nas || !accessData?.device_type}
                    className="w-full py-2.5 px-4 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
                  >
                    Nao, preciso de acesso remoto
                  </button>
                  {!accessData?.has_nas && (
                    <p className="text-xs text-gray-500">Nenhum NAS Mikrotik vinculado a este contrato.</p>
                  )}
                </div>
              </>
            )}

            {step === 'nat-config' && (
              <>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                  O sistema vai criar um redirecionamento temporario no Mikrotik para voce acessar o equipamento.
                </p>
                <p className="text-sm font-medium mb-2">Tempo de acesso:</p>
                <div className="flex gap-2 mb-6">
                  {[15, 30, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDuration(m)}
                      className={`px-3 py-1.5 rounded text-sm ${
                        duration === m
                          ? 'bg-[#DC2626] text-white'
                          : 'border border-gray-200 dark:border-gray-700'
                      }`}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setStep('choose')} className="px-4 py-2 border rounded-lg text-sm">
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateNat}
                    disabled={creating}
                    className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm disabled:opacity-50 flex items-center gap-2"
                  >
                    {creating && <Loader2 size={14} className="animate-spin" />}
                    Criar Acesso Remoto
                  </button>
                </div>
              </>
            )}

            {step === 'nat-active' && natResult && (
              <>
                <p className="text-sm font-medium text-green-600 dark:text-green-400 mb-3">Acesso Remoto Ativo</p>
                <p className="text-sm text-gray-500 mb-1">Link de acesso:</p>
                <p className="font-mono text-sm break-all mb-3">{natResult.access_url}</p>
                <div className="flex gap-2 mb-4">
                  <button
                    type="button"
                    onClick={() => window.open(natResult.access_url, '_blank', 'noopener,noreferrer')}
                    className="px-3 py-1.5 bg-[#DC2626] text-white rounded text-sm"
                  >
                    Abrir equipamento
                  </button>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(natResult.access_url)}
                    className="px-3 py-1.5 border rounded text-sm"
                  >
                    Copiar link
                  </button>
                </div>
                <p className="text-sm text-gray-500 mb-4">
                  Expira em: <strong>{formatCountdown(secondsLeft)}</strong>
                </p>
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full py-2 border border-red-200 text-red-600 rounded-lg text-sm hover:bg-red-50 dark:hover:bg-red-950/20"
                >
                  Encerrar acesso agora
                </button>
              </>
            )}

            {step !== 'nat-active' && (
              <button type="button" onClick={handleClose} className="mt-4 w-full py-2 text-sm text-gray-500 hover:underline">
                Cancelar
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
