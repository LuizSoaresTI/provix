'use client';

import { useEffect, useState } from 'react';
import { IoSyncOutline } from 'react-icons/io5';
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

export default function ContractDeviceFields({
  contractId,
  deviceType,
  deviceAccessPort,
  onSaved,
}: Props) {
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
    'w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs text-gray-900 outline-none transition-colors focus:border-black/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white';

  return (
    <div className="flex h-full flex-col rounded-[20px] border border-black/[0.06] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
      <h3 className="text-[14px] font-bold text-gray-900 dark:text-white">
        Equipamento do Cliente
      </h3>
      <p className="mt-1 text-xs text-gray-500 dark:text-white/50">
        Dispositivo fornecido ou instalado.
      </p>

      <div className="mt-4 space-y-2.5 text-xs">
        {DEVICE_OPTIONS.map((opt) => (
          <label
            key={opt.value}
            className="flex cursor-pointer items-center gap-2.5 text-gray-800 dark:text-white/85"
          >
            <input
              type="radio"
              name="device_type"
              value={opt.value}
              checked={type === opt.value}
              onChange={() => handleTypeChange(opt.value)}
              className="h-4 w-4 accent-[#111215] dark:accent-white"
            />
            <span className={type === opt.value ? 'font-semibold text-gray-900 dark:text-white' : ''}>
              {opt.label}
              {opt.fixedPort && (
                <span className="ml-1 font-normal text-gray-500 dark:text-white/45">
                  (porta 80 fixa)
                </span>
              )}
            </span>
          </label>
        ))}
      </div>

      {type && type !== 'ont_huawei' && (
        <div className="mt-3.5">
          <label className="mb-1 block text-[11px] font-semibold text-gray-700 dark:text-white/80">
            Porta de acesso
          </label>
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

      <div className="mt-auto pt-4">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !type}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-4 py-2 text-xs font-semibold text-gray-800 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/90 dark:hover:bg-white/[0.08]"
        >
          {saving && <IoSyncOutline size={13} className="animate-spin" />}
          Salvar equipamentos
        </button>
      </div>
    </div>
  );
}
