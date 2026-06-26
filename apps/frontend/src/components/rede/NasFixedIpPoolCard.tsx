'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { getNasIpPool, type NasIpPoolSummary } from '@/lib/nas-ip-pool-api';
import { updateNas } from '@/lib/network-api';

type Props = {
  nasId: string;
  initialStart?: string | null;
  initialEnd?: string | null;
  onSaved?: () => void;
};

function apiErrorMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export default function NasFixedIpPoolCard({ nasId, initialStart, initialEnd, onSaved }: Props) {
  const [rangeStart, setRangeStart] = useState(initialStart || '');
  const [rangeEnd, setRangeEnd] = useState(initialEnd || '');
  const [summary, setSummary] = useState<NasIpPoolSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setRangeStart(initialStart || '');
    setRangeEnd(initialEnd || '');
  }, [initialStart, initialEnd]);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const { data } = await getNasIpPool(nasId);
      setSummary(data);
    } catch {
      setSummary(null);
    } finally {
      setLoadingSummary(false);
    }
  }, [nasId]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleSave = async () => {
    setError('');
    setSuccess('');
    const start = rangeStart.trim();
    const end = rangeEnd.trim();
    if ((start && !end) || (!start && end)) {
      setError('Informe o inicio e o fim da faixa, ou deixe ambos vazios para remover a configuracao.');
      return;
    }
    setSaving(true);
    try {
      await updateNas(nasId, {
        fixedIpRangeStart: start || null,
        fixedIpRangeEnd: end || null,
      });
      setSuccess('Faixa de IP fixo salva com sucesso.');
      await loadSummary();
      onSaved?.();
    } catch (e: unknown) {
      setError(apiErrorMessage(e, 'Nao foi possivel salvar a faixa de IP fixo.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5 mb-6">
      <h3 className="font-semibold text-base mb-4">Pool de IP Fixo</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm mb-4">
        <div>
          <label className="block text-gray-500 mb-1">Inicio da faixa</label>
          <input
            type="text"
            value={rangeStart}
            onChange={(e) => setRangeStart(e.target.value)}
            placeholder="Ex: 192.0.2.10"
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono text-sm focus:ring-2 focus:ring-primary focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-gray-500 mb-1">Fim da faixa</label>
          <input
            type="text"
            value={rangeEnd}
            onChange={(e) => setRangeEnd(e.target.value)}
            placeholder="Ex: 192.0.2.50"
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono text-sm focus:ring-2 focus:ring-primary focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400 mb-3">{error}</p>
      )}
      {success && (
        <p className="text-sm text-green-600 dark:text-green-400 mb-3">{success}</p>
      )}

      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2"
      >
        {saving && <Loader2 size={14} className="animate-spin" />}
        Salvar
      </button>

      <div className="mt-5 pt-4 border-t border-gray-200 dark:border-gray-800 text-sm">
        <span className="text-gray-500 block mb-2">Resumo do pool</span>
        {loadingSummary ? (
          <span className="flex items-center gap-2 text-gray-500">
            <Loader2 size={14} className="animate-spin" /> Carregando...
          </span>
        ) : summary && summary.fixed_ip_range_start && summary.fixed_ip_range_end ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <span className="text-gray-500 block text-xs">Total na faixa</span>
              <span className="font-semibold">{summary.total_in_range}</span>
            </div>
            <div>
              <span className="text-gray-500 block text-xs">Em uso</span>
              <span className="font-semibold">{summary.in_use}</span>
            </div>
            <div>
              <span className="text-gray-500 block text-xs">Disponiveis</span>
              <span className="font-semibold text-green-600 dark:text-green-400">{summary.available}</span>
            </div>
          </div>
        ) : (
          <p className="text-gray-500">Nenhuma faixa configurada. Preencha inicio e fim e clique em Salvar.</p>
        )}
      </div>
    </div>
  );
}
