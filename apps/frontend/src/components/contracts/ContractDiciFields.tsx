'use client';

import { useEffect, useRef, useState } from 'react';
import { IoSyncOutline } from 'react-icons/io5';
import { updateContract } from '@/lib/isp-api';
import {
  ACCESS_MEDIUM_OPTIONS,
  ACCESS_TECHNOLOGY_LABELS,
  AccessMedium,
  fiberDiciDefaults,
  technologiesForMedium,
} from '@/lib/contract-dici';

type EditProps = {
  mode?: 'edit';
  contractId: string;
  accessMedium?: string | null;
  accessTechnology?: string | null;
  diciFiberLink?: boolean;
  className?: string;
  onSaved: () => void;
};

type CreateProps = {
  mode: 'create';
  accessMedium: AccessMedium;
  accessTechnology: string;
  diciFiberLink?: false;
  className?: string;
  onChange: (fields: { accessMedium: AccessMedium; accessTechnology: string }) => void;
};

type Props = EditProps | CreateProps;

export default function ContractDiciFields(props: Props) {
  const isCreate = props.mode === 'create';
  const [medium, setMedium] = useState<AccessMedium>('');
  const [technology, setTechnology] = useState('');
  const [saving, setSaving] = useState(false);
  const defaultsApplied = useRef(false);

  useEffect(() => {
    if (!isCreate) return;
    setMedium(props.accessMedium);
    setTechnology(props.accessTechnology);
  }, [isCreate, isCreate ? props.accessMedium : '', isCreate ? props.accessTechnology : '']);

  useEffect(() => {
    if (isCreate) return;

    const hasStored = !!(props.accessMedium || props.accessTechnology);
    if (!hasStored && props.diciFiberLink && !defaultsApplied.current) {
      const defaults = fiberDiciDefaults();
      setMedium(defaults.accessMedium);
      setTechnology(defaults.accessTechnology);
      defaultsApplied.current = true;
      return;
    }

    setMedium((props.accessMedium as AccessMedium) || '');
    setTechnology(props.accessTechnology || '');
  }, [isCreate, props.accessMedium, props.accessTechnology, props.diciFiberLink]);

  const techOptions = technologiesForMedium(medium);

  const emitCreate = (nextMedium: AccessMedium, nextTechnology: string) => {
    if (!isCreate) return;
    props.onChange({ accessMedium: nextMedium, accessTechnology: nextTechnology });
  };

  const handleMediumChange = (value: AccessMedium) => {
    setMedium(value);
    const allowed = technologiesForMedium(value);
    const nextTech = value && technology && !allowed.includes(technology) ? '' : technology;
    if (nextTech !== technology) setTechnology(nextTech);
    emitCreate(value, nextTech);
  };

  const handleTechnologyChange = (value: string) => {
    setTechnology(value);
    emitCreate(medium, value);
  };

  const handleSave = async () => {
    if (isCreate || !props.contractId) return;
    if (!medium || !technology) {
      alert('Selecione o meio de transmissao e a tecnologia de acesso');
      return;
    }
    setSaving(true);
    try {
      await updateContract(props.contractId, {
        accessMedium: medium,
        accessTechnology: technology,
      });
      props.onSaved();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      alert(err.response?.data?.message || 'Erro ao salvar classificacao DICI');
    } finally {
      setSaving(false);
    }
  };

  const selectClass =
    'w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs text-gray-900 outline-none transition-colors focus:border-black/25 disabled:bg-[#F5F6F8] disabled:text-gray-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:border-white/25 dark:disabled:bg-white/[0.02]';

  return (
    <div
      className={`flex h-full flex-col rounded-[20px] border border-black/[0.06] bg-white p-6 text-sm shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C] ${props.className ?? 'mt-6'}`}
    >
      <h3 className="text-[14px] font-bold text-gray-900 dark:text-white">
        Classificação Anatel DICI
      </h3>
      <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-white/50">
        Meio de transmissão e tecnologia exigidos no SCM.
      </p>
      {!isCreate && props.diciFiberLink && !props.accessMedium && !props.accessTechnology && (
        <p className="mt-2.5 text-xs text-amber-600 dark:text-amber-400">
          Vínculo de fibra detectado (ONU) — confirme ou ajuste antes de salvar.
        </p>
      )}
      <div className={`mt-4 grid grid-cols-1 gap-3.5 ${isCreate ? 'md:grid-cols-2' : ''}`}>
        <div>
          <label className="mb-1.5 block text-[11.5px] font-semibold text-gray-700 dark:text-white/80">
            Meio de transmissão
          </label>
          <select
            value={medium}
            onChange={(e) => handleMediumChange(e.target.value as AccessMedium)}
            className={selectClass}
          >
            <option value="">Selecione...</option>
            {ACCESS_MEDIUM_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1.5 block text-[11.5px] font-semibold text-gray-700 dark:text-white/80">
            Tecnologia
          </label>
          <select
            value={technology}
            onChange={(e) => handleTechnologyChange(e.target.value)}
            disabled={!medium}
            className={selectClass}
          >
            <option value="">{medium ? 'Selecione...' : 'Selecione o meio primeiro'}</option>
            {techOptions.map((tech) => (
              <option key={tech} value={tech}>
                {ACCESS_TECHNOLOGY_LABELS[tech] || tech}
              </option>
            ))}
          </select>
        </div>
      </div>
      {!isCreate && (
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !medium || !technology}
          className="mt-auto pt-4"
        >
          <span className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-4 py-2 text-xs font-semibold text-gray-800 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/90 dark:hover:bg-white/[0.08]">
            {saving && <IoSyncOutline size={13} className="animate-spin" />}
            Salvar classificação DICI
          </span>
        </button>
      )}
    </div>
  );
}
