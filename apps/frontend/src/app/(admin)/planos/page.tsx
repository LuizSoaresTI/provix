'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, CreditCard } from 'lucide-react';
import { getPlans, togglePlanStatus } from '@/lib/providers-api';
import { SaasPlan } from '@/types';

export default function PlanosPage() {
  const router = useRouter();
  const [plans, setPlans] = useState<SaasPlan[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchPlans = async () => {
    setLoading(true);
    try {
      const { data } = await getPlans();
      setPlans(data);
    } catch (e) {}
    setLoading(false);
  };

  useEffect(() => { fetchPlans(); }, []);

  const handleToggle = async (id: string) => {
    await togglePlanStatus(id);
    fetchPlans();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Planos SaaS</h1>
        <button
          onClick={() => router.push('/planos/novo')}
          className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium transition-colors"
        >
          <Plus size={16} /> Novo Plano
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="border border-border rounded-lg p-5 bg-card animate-pulse h-48"></div>
          ))}
        </div>
      ) : plans.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <CreditCard size={40} className="mx-auto mb-2 opacity-50" />
          Nenhum plano cadastrado
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {plans.map((plan) => (
            <div key={plan.id} className="border border-border rounded-lg p-5 bg-card">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-lg">{plan.name}</h3>
                <button
                  onClick={() => handleToggle(plan.id)}
                  className={`px-2 py-1 rounded text-xs font-medium ${plan.is_active ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'}`}
                >
                  {plan.is_active ? 'Ativo' : 'Inativo'}
                </button>
              </div>
              {plan.description && <p className="text-sm text-muted-foreground mb-3">{plan.description}</p>}
              <div className="space-y-1 text-sm mb-4">
                <div className="flex justify-between"><span className="text-muted-foreground">Mensal</span><span className="font-medium">R$ {plan.price_monthly}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Anual</span><span className="font-medium">R$ {plan.price_yearly}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Max clientes</span><span>{plan.max_clients}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Max usuários</span><span>{plan.max_users}</span></div>
              </div>
              <button
                onClick={() => router.push(`/planos/${plan.id}/editar`)}
                className="text-sm text-primary hover:underline"
              >
                Editar plano →
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
