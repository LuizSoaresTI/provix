'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import ContractTemplateEditor, {
  ContractTemplateEditorHandle,
} from '@/components/contracts/ContractTemplateEditor';
import ComodatoVariablesHelper from '@/components/comodato/ComodatoVariablesHelper';
import {
  COMODATO_CONTRACT_TYPE_LABELS,
  ComodatoContractType,
  extractComodatoApiMessage,
  getComodatoTemplate,
  saveComodatoTemplate,
} from '@/lib/comodato-api';

const TAB_TYPES: ComodatoContractType[] = [
  'residencial',
  'residencial_comodato',
  'empresarial',
];

export default function ComodatoTemplatesPage() {
  const router = useRouter();
  const editorRef = useRef<ContractTemplateEditorHandle>(null);
  const [activeType, setActiveType] = useState<ComodatoContractType>('residencial');
  const [templates, setTemplates] = useState<Record<ComodatoContractType, string>>({
    residencial: '',
    residencial_comodato: '',
    empresarial: '',
  });
  const [loadingType, setLoadingType] = useState<ComodatoContractType | null>('residencial');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingType(activeType);

    getComodatoTemplate(activeType)
      .then((r) => {
        if (cancelled) return;
        setTemplates((prev) => ({
          ...prev,
          [activeType]: r.data.template_content || '',
        }));
      })
      .catch((error) => {
        if (!cancelled) alert(extractComodatoApiMessage(error));
      })
      .finally(() => {
        if (!cancelled) setLoadingType(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeType]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveComodatoTemplate(activeType, templates[activeType]);
      alert('Modelo salvo com sucesso');
    } catch (error) {
      alert(extractComodatoApiMessage(error));
    }
    setSaving(false);
  };

  const currentTemplate = templates[activeType];
  const isLoading = loadingType === activeType;

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <button
          type="button"
          onClick={() => router.push('/financeiro/contratos')}
          className="text-gray-500 hover:text-gray-700"
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-xl font-bold">Termo de Comodato</h1>
          <p className="text-sm text-gray-500">
            Modelos por tipo de contrato (residencial, residencial com comodato, empresarial)
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {TAB_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setActiveType(type)}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
              activeType === type
                ? 'bg-[#DC2626] text-white border-[#DC2626]'
                : 'bg-white dark:bg-[#111111] border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:border-[#F97316]'
            }`}
          >
            {COMODATO_CONTRACT_TYPE_LABELS[type]}
          </button>
        ))}
      </div>

      {!currentTemplate && !isLoading && (
        <div className="mb-4 p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg text-sm text-blue-800 dark:text-blue-300">
          Nenhum conteudo cadastrado para{' '}
          <strong>{COMODATO_CONTRACT_TYPE_LABELS[activeType]}</strong>. Edite abaixo e salve.
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-gray-400" size={28} />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1">
            <ComodatoVariablesHelper editorRef={editorRef} />
          </div>

          <div className="lg:col-span-3">
            <ContractTemplateEditor
              ref={editorRef}
              value={currentTemplate}
              onChange={(html) =>
                setTemplates((prev) => ({ ...prev, [activeType]: html }))
              }
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => router.push('/financeiro/contratos')}
                className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar Modelo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
