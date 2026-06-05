'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createPlan } from '@/lib/providers-api';

function slugify(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export default function NovoPlanPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: '', slug: '', description: '',
    priceMonthly: 0, priceYearly: 0,
    maxClients: 100, maxUsers: 3, maxConnections: 100,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await createPlan(form);
      router.push('/planos');
    } catch (e) {}
    setLoading(false);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Novo Plano</h1>
      <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Nome *</label>
          <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value, slug: slugify(e.target.value) })} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Slug</label>
          <input type="text" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Descrição</label>
          <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Preço mensal (R$) *</label>
            <input type="number" step="0.01" min="0" required value={form.priceMonthly} onChange={(e) => setForm({ ...form, priceMonthly: +e.target.value })} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Preço anual (R$)</label>
            <input type="number" step="0.01" min="0" value={form.priceYearly} onChange={(e) => setForm({ ...form, priceYearly: +e.target.value })} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Max clientes</label>
            <input type="number" min="0" value={form.maxClients} onChange={(e) => setForm({ ...form, maxClients: +e.target.value })} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Max usuários</label>
            <input type="number" min="0" value={form.maxUsers} onChange={(e) => setForm({ ...form, maxUsers: +e.target.value })} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
          </div>
        </div>
        <div className="flex gap-3 pt-4">
          <button type="button" onClick={() => router.push('/planos')} className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent">Cancelar</button>
          <button type="submit" disabled={loading} className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2">
            {loading && <Loader2 size={14} className="animate-spin" />} Cadastrar
          </button>
        </div>
      </form>
    </div>
  );
}
