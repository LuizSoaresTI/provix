'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getConfiguredGateways } from '@/lib/api';
import { updateContract } from '@/lib/isp-api';

const GATEWAY_LABELS: Record<string, string> = {
  efi: 'Efi (Gerencianet)',
  asaas: 'Asaas',
  sicoob: 'Sicoob',
  internal: 'Cobranca Interna',
};

type Props = {
  contractId: string;
  gateway?: string | null;
  onSaved: () => void;
};

export default function ContractGatewayFields({ contractId, gateway, onSaved }: Props) {
  const [value, setValue] = useState(gateway || '');
  const [options, setOptions] = useState<{ value: string; label: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setValue(gateway || '');
  }, [gateway]);

  useEffect(() => {
    getConfiguredGateways()
      .then((r) => {
        const list: { value: string; label: string }[] = Array.isArray(r.data)
          ? r.data
          : r.data?.gateways || [];
        setOptions(list);
      })
      .catch(() => setOptions([]));
  }, []);

  const handleSave = async () => {
    if (!value) {
      alert('Selecione o portador de cobranca');
      return;
    }
    setSaving(true);
    try {
      await updateContract(contractId, { gateway: value });
      onSaved();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      alert(err.response?.data?.message || 'Erro ao salvar portador');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <span className="provix-label block">Gateway</span>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <select
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="rounded-lg border border-gray-200 bg-transparent px-3 py-2 text-sm dark:border-gray-700"
        >
          <option value="">Selecione...</option>
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label || GATEWAY_LABELS[opt.value] || opt.value}
            </option>
          ))}
          {value && !options.some((o) => o.value === value) && (
            <option value={value}>{GATEWAY_LABELS[value] || value}</option>
          )}
        </select>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || value === (gateway || '')}
          className="rounded-lg border border-[#DC2626] px-3 py-2 text-xs font-medium text-[#DC2626] disabled:opacity-50"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : 'Salvar'}
        </button>
      </div>
      {value && (
        <p className="mt-1 text-xs text-gray-500">
          Atual: {GATEWAY_LABELS[value] || value}
        </p>
      )}
    </div>
  );
}
