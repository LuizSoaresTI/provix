'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createContract, getClients, getServicePlans } from '@/lib/isp-api';

export default function NovoContratoPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [clients, setClients] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [form, setForm] = useState({ clientId: searchParams.get('clientId') || '', servicePlanId: '', price: 0, dueDay: 10, startDate: new Date().toISOString().split('T')[0], endDate: '', pppoeUsername: '', pppoePassword: '', ipAddress: '', macAddress: '', notes: '' });

  useEffect(() => {
    getClients({ limit: 200 }).then(r => setClients(r.data.data)).catch(() => {});
    getServicePlans().then(r => setPlans(r.data)).catch(() => {});
  }, []);

  const handlePlanChange = (planId: string) => {
    const plan = plans.find(p => p.id === planId);
    setForm(f => ({ ...f, servicePlanId: planId, price: plan ? +plan.price : 0 }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true);
    try { const res = await createContract(form); router.push('/contratos'); } catch (err) { setLoading(false); }
  };

  const set = (k: string, v: any) => setForm(f => ({ ...f, [k]: v }));

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Novo Contrato</h1>
      <form onSubmit={handleSubmit} className="max-w-2xl space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div><label className="block text-sm font-medium mb-1">Cliente *</label><select required value={form.clientId} onChange={e => set('clientId', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"><option value="">Selecione...</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label className="block text-sm font-medium mb-1">Plano *</label><select required value={form.servicePlanId} onChange={e => handlePlanChange(e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"><option value="">Selecione...</option>{plans.map(p => <option key={p.id} value={p.id}>{p.name} - R${(+p.price).toFixed(2)}</option>)}</select></div>
          <div><label className="block text-sm font-medium mb-1">Preço (R$) *</label><input type="number" step="0.01" required value={form.price} onChange={e => set('price', +e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">Dia Vencimento *</label><input type="number" min={1} max={31} required value={form.dueDay} onChange={e => set('dueDay', +e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">Data Início *</label><input type="date" required value={form.startDate} onChange={e => set('startDate', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">Data Fim</label><input type="date" value={form.endDate} onChange={e => set('endDate', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">PPPoE Username</label><input value={form.pppoeUsername} onChange={e => set('pppoeUsername', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">PPPoE Password</label><input value={form.pppoePassword} onChange={e => set('pppoePassword', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">IP Address</label><input value={form.ipAddress} onChange={e => set('ipAddress', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">MAC Address</label><input value={form.macAddress} onChange={e => set('macAddress', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        </div>
        <div><label className="block text-sm font-medium mb-1">Observações</label><textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={() => router.push('/contratos')} className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent">Cancelar</button>
          <button type="submit" disabled={loading} className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Salvar</button>
        </div>
      </form>
    </div>
  );
}
