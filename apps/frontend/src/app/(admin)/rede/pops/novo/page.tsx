'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createPop } from '@/lib/network-api';

export default function NovoPopPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', address: '', city: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true);
    try { await createPop(form); router.push('/rede/pops'); } catch (err: any) { alert(err.response?.data?.message || 'Erro'); setLoading(false); }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Novo POP</h1>
      <form onSubmit={handleSubmit} className="max-w-lg space-y-4">
        <div><label className="block text-sm font-medium mb-1">Nome *</label><input required value={form.name} onChange={e => setForm({...form, name: e.target.value})} className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        <div><label className="block text-sm font-medium mb-1">Descrição</label><textarea value={form.description} onChange={e => setForm({...form, description: e.target.value})} rows={2} className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        <div><label className="block text-sm font-medium mb-1">Endereço</label><input value={form.address} onChange={e => setForm({...form, address: e.target.value})} className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        <div><label className="block text-sm font-medium mb-1">Cidade</label><input value={form.city} onChange={e => setForm({...form, city: e.target.value})} className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={() => router.push('/rede/pops')} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Cancelar</button>
          <button type="submit" disabled={loading} className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Cadastrar</button>
        </div>
      </form>
    </div>
  );
}
