'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { updateContract } from '@/lib/isp-api';

const DEVICE_OPTIONS = [
  { value: 'ont_huawei', label: 'ONT Huawei', defaultPort: 80, fixedPort: true },
  { value: 'router_mikrotik', label: 'Roteador Mikrotik', defaultPort: 8291, fixedPort: false },
  { value: 'router_tplink', label: 'Roteador TP-Link', defaultPort: 8080, fixedPort: false },
  { value: 'router_other', label: 'Outro', defaultPort: 80, fixedPort: false },
] as const;

type Props = {
  contractId: string;
  deviceType?: string | null;
  deviceAccessPort?: number | null;
  onSaved: () => void;
};

export default function ContractDeviceFields({ contractId, deviceType, deviceAccessPort, onSaved }: Props) {
  const [type, setType] = useState(deviceType || '');
  const [port, setPort] = useState(deviceAccessPort || 80);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setType(deviceType || '');
    setPort(deviceAccessPort || 80);
  }, [deviceType, deviceAccessPort]);

  const selected = DEVICE_OPTIONS.find((d) => d.value === type);

  const handleTypeChange = (value: string) => {
    setType(value);
    const opt = DEVICE_OPTIONS.find((d) => d.value === value);
    if (opt) setPort(opt.defaultPort);
  };

  const handleSave = async () => {
    if (!type) {
      alert('Selecione o tipo de equipamento');
      return;
    }
    setSaving(true);
    try {
      await updateContract(contractId, {
        deviceType: type,
        deviceAccessPort: type === 'ont_huawei' ? 80 : port,
      });
      onSaved();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao salvar equipamento');
    } finally {
      setSaving(false);
    }
  };

  const inp =
    'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  return (
    <div className="provix-card mt-6 text-sm">
      <h3 className="font-semibold mb-4 text-primary">Equipamento do Cliente</h3>
      <div className="space-y-3">
        {DEVICE_OPTIONS.map((opt) => (
          <label key={opt.value} className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="device_type"
              value={opt.value}
              checked={type === opt.value}
              onChange={() => handleTypeChange(opt.value)}
            />
            <span>{opt.label}</span>
            {opt.fixedPort && <span className="text-xs text-gray-500">(porta 80 fixa)</span>}
          </label>
        ))}
      </div>

      {type && type !== 'ont_huawei' && (
        <div className="mt-4 max-w-xs">
          <label className="block text-sm font-medium mb-1">Porta de acesso</label>
          <input
            type="number"
            min={1}
            max={65535}
            value={port}
            onChange={(e) => setPort(parseInt(e.target.value, 10) || selected?.defaultPort || 80)}
            className={inp}
            placeholder="Porta de acesso"
          />
        </div>
      )}

      <button
        type="button"
        onClick={handleSave}
        disabled={saving || !type}
        className="mt-4 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm disabled:opacity-50 flex items-center gap-2"
      >
        {saving && <Loader2 size={14} className="animate-spin" />}
        Salvar equipamento
      </button>
    </div>
  );
}
