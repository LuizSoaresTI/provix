'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import ContractTemplateEditor, {
  ContractTemplateEditorHandle,
} from '@/components/contracts/ContractTemplateEditor';
import {
  CONTRACT_TEMPLATE_VARIABLES,
  getPlanTemplate,
  savePlanTemplate,
} from '@/lib/contract-templates-api';

export default function FinanceiroPlanoContratoPage() {
  const { planId } = useParams();
  const router = useRouter();
  const editorRef = useRef<ContractTemplateEditorHandle>(null);
  const [planName, setPlanName] = useState('');
  const [template, setTemplate] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showAllVars, setShowAllVars] = useState(false);

  useEffect(() => {
    if (!planId) return;
    getPlanTemplate(planId as string)
      .then((r) => {
        setPlanName(r.data.name || '');
        setTemplate(r.data.contract_template || '');
      })
      .catch(() => alert('Erro ao carregar modelo'))
      .finally(() => setLoading(false));
  }, [planId]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await savePlanTemplate(planId as string, template);
      alert('Modelo salvo com sucesso');
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao salvar');
    }
    setSaving(false);
  };

  const quickVars = ['{{cliente_nome}}', '{{plano_valor}}', '{{provedor_cnpj}}', '{{data_atual}}'];

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-gray-400" size={28} />
      </div>
    );
  }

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
          <h1 className="text-xl font-bold">Modelo de Contrato</h1>
          <p className="text-sm text-gray-500">{planName}</p>
        </div>
      </div>

      {!template && (
        <div className="mb-4 p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg text-sm text-blue-800 dark:text-blue-300">
          Este plano ainda nao possui modelo. Edite abaixo e clique em Salvar Modelo.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <div className="lg:col-span-1 space-y-3">
          <h3 className="text-sm font-semibold">Variaveis disponiveis</h3>
          <div className="flex flex-wrap gap-2">
            {quickVars.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => editorRef.current?.insertVariable(v)}
                className="px-2 py-1 text-xs border border-gray-200 dark:border-gray-700 rounded hover:bg-gray-50 dark:hover:bg-gray-800 font-mono"
              >
                {v}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowAllVars(!showAllVars)}
              className="px-2 py-1 text-xs text-[#DC2626] hover:underline"
            >
              {showAllVars ? 'Ocultar' : '+ ver todas'}
            </button>
          </div>

          {showAllVars && (
            <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
              {CONTRACT_TEMPLATE_VARIABLES.map((group) => (
                <div key={group.group}>
                  <p className="text-xs font-medium text-gray-500 mb-1">{group.group}</p>
                  <div className="flex flex-wrap gap-1">
                    {group.vars.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => editorRef.current?.insertVariable(v)}
                        className="px-1.5 py-0.5 text-[10px] border border-gray-200 dark:border-gray-700 rounded font-mono hover:bg-gray-50 dark:hover:bg-gray-800"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-3">
          <ContractTemplateEditor
            ref={editorRef}
            value={template}
            onChange={setTemplate}
          />
          <div className="flex justify-end gap-2 mt-4">
            <button
              type="button"
              onClick={() => router.push('/financeiro/contratos')}
              className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm"
            >
              Cancelar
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
    </div>
  );
}
