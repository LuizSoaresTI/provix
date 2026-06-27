'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createServicePlan } from '@/lib/isp-api';

export default function NovoPlanoServicoPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', downloadMbps: 0, uploadMbps: 0, price: 0 });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true);
    try { await createServicePlan(form); router.push('/planos-servico'); } catch (e) {} setLoading(false);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Novo Plano de Serviço</h1>
      <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
        <div><label className="block text-sm font-medium mb-1">Nome *</label><input required value={form.name} onChange={e => setForm({...form, name: e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        <div><label className="block text-sm font-medium mb-1">Descrição</label><textarea value={form.description} onChange={e => setForm({...form, description: e.target.value})} rows={2} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        <div className="grid grid-cols-3 gap-4">
          <div><label className="block text-sm font-medium mb-1">Upload (Mbps)</label><input type="number" min={0} value={form.uploadMbps} onChange={e => setForm({...form, uploadMbps: +e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">Download (Mbps)</label><input type="number" min={0} value={form.downloadMbps} onChange={e => setForm({...form, downloadMbps: +e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">Preço (R$)</label><input type="number" step="0.01" min={0} value={form.price} onChange={e => setForm({...form, price: +e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={() => router.push('/planos-servico')} className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent">Cancelar</button>
          <button type="submit" disabled={loading} className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Salvar</button>
        </div>
      </form>
    </div>
  );
}
