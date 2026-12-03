'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, Wifi } from 'lucide-react';
import { deleteServicePlan, getServicePlans, toggleServicePlan } from '@/lib/isp-api';
import PromoBadge from '@/components/service-plans/PromoBadge';
import { planMatchesQuery } from '@/components/service-plans/PlanSearchSelect';

export default function PlanosServicoPage() {
  const router = useRouter();
  const [plans, setPlans] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const fetch = () => {
    setLoading(true);
    getServicePlans({ includeInactive: true })
      .then((r) => setPlans(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  };
  useEffect(fetch, []);

  const planIsActive = (plan: { is_active?: unknown }) =>
    plan.is_active === true || plan.is_active === 1 || plan.is_active === '1';

  const handleToggle = async (id: string) => {
    try {
      await toggleServicePlan(id);
      fetch();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string | string[] } } };
      const msg = apiErr.response?.data?.message;
      alert(Array.isArray(msg) ? msg.join(', ') : msg || 'Erro ao alterar status do plano');
    }
  };

  const handleActivate = async (plan: { id: string | number; name: string }) => {
    if (
      !confirm(
        `Ativar o plano "${plan.name}"?\n\nEle volta a ficar disponivel para novos contratos.`,
      )
    ) {
      return;
    }
    await handleToggle(String(plan.id));
  };

  const handleDeactivate = async (plan: { id: string | number; name: string }) => {
    if (
      !confirm(
        `Desativar o plano "${plan.name}"?\n\nO plano permanece no sistema (soft delete). Planos com contratos vinculados nao podem ser desativados por aqui.`,
      )
    ) {
      return;
    }
    try {
      await deleteServicePlan(plan.id);
      fetch();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string | string[] } } };
      const msg = apiErr.response?.data?.message;
      alert(Array.isArray(msg) ? msg.join(', ') : msg || 'Erro ao desativar plano');
    }
  };

  const visiblePlans = plans.filter((plan) => planMatchesQuery(plan, query));

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Planos de Serviço</h1>
        <button onClick={() => router.push('/configuracoes/planos/novo')} className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium"><Plus size={16} />Novo Plano</button>
      </div>

      {!loading && plans.length > 0 ? (
        <div className="relative mb-4 max-w-md">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Pesquisar plano"
            className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-800"
          />
        </div>
      ) : null}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">{Array.from({length:3}).map((_,i) => <div key={i} className="h-40 bg-gray-100 dark:bg-gray-800 rounded-xl animate-pulse"></div>)}</div>
      ) : plans.length === 0 ? (
        <div className="provix-table-wrap">
          <div className="text-center py-12 text-gray-500">
            <Wifi size={40} className="mx-auto mb-2 opacity-50" />
            <p>Nenhum plano cadastrado.</p>
            <p className="text-sm mt-1">Sem planos não é possível gerar faturas.</p>
          </div>
        </div>
      ) : visiblePlans.length === 0 ? (
          <div className="provix-table-wrap">
            <div className="text-center py-12 text-gray-500">
              <p>Nenhum plano encontrado.</p>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visiblePlans.map(plan => (
            <div key={plan.id} className="provix-card">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold">{plan.name}</h3>
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${planIsActive(plan) ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'}`}>{planIsActive(plan) ? 'Ativo' : 'Inativo'}</span>
              </div>
              {plan.description && <p className="text-xs text-gray-500 mb-2">{plan.description}</p>}
              <div className="space-y-1 text-sm text-gray-600 dark:text-gray-400 mb-3">
                <div className="flex justify-between">
                  <span>Upload</span>
                  <span className="font-medium text-gray-900 dark:text-gray-100">{plan.upload_mbps} Mbps</span>
                </div>
                <div className="flex justify-between">
                  <span>Download</span>
                  <span className="font-medium text-gray-900 dark:text-gray-100">{plan.download_mbps} Mbps</span>
                </div>
              </div>
              <p className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">R$ {Number(plan.price).toFixed(2).replace('.', ',')}<span className="text-sm font-normal text-gray-500">/mês</span></p>
              {plan.promo_enabled ? <PromoBadge promoPrice={plan.promo_price} promoMonths={plan.promo_months} /> : null}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => router.push(`/configuracoes/planos/${plan.id}/editar`)}
                  className="text-xs text-primary hover:underline"
                >
                  Editar
                </button>
                {planIsActive(plan) ? (
                  <button
                    type="button"
                    onClick={() => handleDeactivate(plan)}
                    className="text-xs text-red-600 hover:underline dark:text-red-400"
                  >
                    Desativar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleActivate(plan)}
                    className="text-xs text-green-700 hover:underline dark:text-green-400"
                  >
                    Ativar
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
