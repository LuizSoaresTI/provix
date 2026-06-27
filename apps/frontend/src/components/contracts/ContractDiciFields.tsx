'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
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
  onSaved: () => void;
};

type CreateProps = {
  mode: 'create';
  accessMedium: AccessMedium;
  accessTechnology: string;
  diciFiberLink?: false;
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
    'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  return (
    <div className="provix-card mt-6 text-sm">
      <h3 className="font-semibold mb-1 text-primary">Classificacao Anatel DICI</h3>
      <p className="text-xs text-gray-500 mb-4">
        Meio de transmissao e tecnologia exigidos no arquivo SCM Acessos Mensal. Obrigatorio para geracao do DICI.
      </p>
      {!isCreate && props.diciFiberLink && !props.accessMedium && !props.accessTechnology && (
        <p className="text-xs text-amber-600 dark:text-amber-400 mb-3">
          Vinculo de fibra detectado (ONU) — valores sugeridos preenchidos; confirme ou ajuste antes de salvar.
        </p>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">Meio de transmissao</label>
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
          <label className="block text-sm font-medium mb-1">Tecnologia</label>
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
          className="mt-4 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm disabled:opacity-50 flex items-center gap-2"
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          Salvar classificacao DICI
        </button>
      )}
    </div>
  );
}
