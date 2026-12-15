'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Radio } from 'lucide-react';
import { getPops, togglePop } from '@/lib/network-api';

export default function PopsPage() {
  const router = useRouter();
  const [pops, setPops] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetch = () => { setLoading(true); getPops().then(r => setPops(r.data)).catch(() => {}).finally(() => setLoading(false)); };
  useEffect(fetch, []);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">POPs</h1>
        <button onClick={() => router.push('/rede/pops/novo')} className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium"><Plus size={16} />Novo POP</button>
      </div>
      {loading ? <div className="animate-pulse h-32 bg-gray-100 dark:bg-gray-800 rounded-xl"></div> :
      pops.length === 0 ? <div className="text-center py-12 text-gray-500"><Radio size={40} className="mx-auto mb-2 opacity-50" />Nenhum POP cadastrado</div> :
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {pops.map(pop => (
          <div key={pop.id} className="provix-card">
            <div className="flex items-center justify-between mb-2 gap-2">
              <div className="min-w-0">
                <span className="font-mono text-xs text-gray-500">ID {pop.id}</span>
                <h3 className="font-semibold">{pop.name}</h3>
              </div>
              <button onClick={() => togglePop(pop.id).then(fetch)} className={`px-2 py-1 rounded text-xs font-medium ${pop.is_active ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'}`}>{pop.is_active ? 'Ativo' : 'Inativo'}</button>
            </div>
            {pop.description && <p className="text-sm text-gray-500 mb-2">{pop.description}</p>}
            {pop.city && <p className="text-xs text-gray-400">{pop.city}</p>}
            <button onClick={() => router.push(`/rede/pops/${pop.id}/editar`)} className="mt-3 text-xs text-primary hover:underline">Editar</button>
          </div>
        ))}
      </div>}
    </div>
  );
}
