'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Wifi } from 'lucide-react';
import { getServicePlans, toggleServicePlan } from '@/lib/isp-api';

export default function PlanosServicoPage() {
  const router = useRouter();
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetch = async () => { setLoading(true); try { const { data } = await getServicePlans(); setPlans(data); } catch (e) {} setLoading(false); };
  useEffect(() => { fetch(); }, []);

  const handleToggle = async (id: string) => { await toggleServicePlan(id); fetch(); };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Planos de Serviço</h1>
        <button onClick={() => router.push('/planos-servico/novo')} className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium"><Plus size={16} />Novo Plano</button>
      </div>
      {loading ? <div className="grid grid-cols-1 md:grid-cols-3 gap-4">{Array.from({length:3}).map((_,i) => <div key={i} className="border border-border rounded-lg p-5 bg-card animate-pulse h-40"></div>)}</div> :
      plans.length === 0 ? <div className="text-center py-12 text-muted-foreground"><Wifi size={40} className="mx-auto mb-2 opacity-50" />Nenhum plano cadastrado</div> :
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {plans.map(p => (
          <div key={p.id} className="border border-border rounded-lg p-5 bg-card">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-lg">{p.name}</h3>
              <button onClick={() => handleToggle(p.id)} className={`px-2 py-1 rounded text-xs font-medium ${p.is_active ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'}`}>{p.is_active ? 'Ativo' : 'Inativo'}</button>
            </div>
            <div className="space-y-1 text-sm mb-3">
              <div className="flex justify-between"><span className="text-muted-foreground">Download</span><span className="font-medium">{p.download_mbps} Mbps</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Upload</span><span className="font-medium">{p.upload_mbps} Mbps</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Preço</span><span className="font-medium">R$ {(+p.price).toFixed(2)}</span></div>
            </div>
            {p.description && <p className="text-xs text-muted-foreground">{p.description}</p>}
          </div>
        ))}
      </div>}
    </div>
  );
}
