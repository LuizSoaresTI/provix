'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, FileText, Wifi, Package } from 'lucide-react';
import api from '@/lib/api';
import { getContractModels, toggleContractModel } from '@/lib/contract-models-api';

const typeLabels: Record<string, string> = {
  residencial: 'Residencial',
  empresarial: 'Empresarial',
  rural: 'Rural',
  outros: 'Outros',
};

export default function ContratosModelosPage() {
  const router = useRouter();
  const [plans, setPlans] = useState<any[]>([]);
  const [models, setModels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetch = () => {
    setLoading(true);
    Promise.all([
      api.get('/isp/service-plans').then((r) => r.data).catch(() => []),
      getContractModels().then((r) => r.data).catch(() => []),
    ])
      .then(([plansData, modelsData]) => {
        setPlans(plansData || []);
        setModels(modelsData || []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(fetch, []);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Modelos de Contrato</h1>
          <p className="text-sm text-gray-500 mt-1">
            Cada plano de servico possui seu proprio modelo. Edite com o editor e use em Gerar Contrato.
          </p>
        </div>
      </div>

      <section className="mb-10">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Package size={18} />
          Termo de Comodato
        </h2>
        <p className="text-sm text-gray-500 mb-4">
          Modelos de impressao do Termo de Comodato por tipo de contrato (equipamentos em comodato).
        </p>
        <button
          type="button"
          onClick={() => router.push('/financeiro/contratos/comodato')}
          className="mb-8 flex items-center gap-2 px-4 py-3 border border-gray-200 dark:border-gray-800 rounded-xl text-sm font-medium hover:border-[#F97316] hover:text-[#F97316] transition-colors bg-white dark:bg-[#111111]"
        >
          <FileText size={16} />
          Editar modelos de Termo de Comodato
        </button>
      </section>

      <section className="mb-10">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Wifi size={18} />
          Modelos por Plano
        </h2>

        {loading ? (
          <div className="animate-pulse h-32 bg-gray-100 dark:bg-gray-800 rounded-xl" />
        ) : plans.length === 0 ? (
          <div className="text-center py-10 text-gray-500 border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
            <p>Nenhum plano cadastrado.</p>
            <p className="text-sm mt-1">Cadastre planos em Configuracoes &gt; Planos de Servico.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {plans.map((plan) => (
              <div
                key={plan.id}
                className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5"
              >
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold">{plan.name}</h3>
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-medium ${
                      plan.is_active
                        ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300'
                        : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                    }`}
                  >
                    {plan.is_active ? 'Ativo' : 'Inativo'}
                  </span>
                </div>
                <p className="text-sm text-gray-500 mb-2">
                  R$ {Number(plan.price).toFixed(2).replace('.', ',')}/mes
                </p>
                <p className="text-xs text-gray-500 mb-3">
                  {plan.contract_template ? 'Modelo cadastrado' : 'Sem modelo — clique em editar'}
                </p>
                <button
                  type="button"
                  onClick={() => router.push(`/financeiro/contratos/plano/${plan.id}`)}
                  className="text-sm text-[#DC2626] hover:underline font-medium"
                >
                  Editar modelo
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <FileText size={18} />
            Modelos legados
          </h2>
          <button
            type="button"
            onClick={() => router.push('/financeiro/contratos/novo')}
            className="flex items-center gap-2 px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            <Plus size={14} />
            Novo modelo legado
          </button>
        </div>
        <p className="text-xs text-gray-500 mb-4">
          Formato antigo (contrato + termo de adesao). Preferir modelos por plano acima.
        </p>

        {loading ? null : models.length === 0 ? (
          <p className="text-sm text-gray-500">Nenhum modelo legado cadastrado.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {models.map((m) => (
              <div
                key={m.id}
                className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5"
              >
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold">{m.name}</h3>
                  <button
                    type="button"
                    onClick={() => toggleContractModel(m.id).then(fetch)}
                    className={`px-2 py-0.5 rounded text-xs font-medium ${
                      m.is_active
                        ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300'
                        : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                    }`}
                  >
                    {m.is_active ? 'Ativo' : 'Inativo'}
                  </button>
                </div>
                <span className="text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300">
                  {typeLabels[m.type] || m.type}
                </span>
                <button
                  type="button"
                  onClick={() => router.push(`/financeiro/contratos/${m.id}/editar`)}
                  className="mt-3 text-xs text-primary hover:underline block"
                >
                  Editar
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
