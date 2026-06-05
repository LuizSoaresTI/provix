'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getClient, updateClient } from '@/lib/isp-api';

export default function EditarClientePage() {
  const { id } = useParams();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<any>(null);

  useEffect(() => {
    if (id) getClient(id as string).then(r => {
      const c = r.data;
      setForm({
        name: c.name || '', cpfCnpj: c.cpf_cnpj || '',
        email: c.email || '', phone: c.phone || '',
        whatsapp: c.whatsapp || '', status: c.status || 'active',
        notes: c.notes || '',
      });
    }).catch(() => {});
  }, [id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await updateClient(id as string, form);
      router.push(`/clientes/${id}`);
    } catch (err) { setLoading(false); }
  };

  if (!form) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;

  const set = (k: string, v: string) => setForm((f: any) => ({ ...f, [k]: v }));

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Editar Cliente</h1>
      <form onSubmit={handleSubmit} className="max-w-2xl space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Nome *</label>
            <input required value={form.name} onChange={e => set('name', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">CPF/CNPJ</label>
            <input value={form.cpfCnpj} onChange={e => set('cpfCnpj', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">E-mail</label>
            <input type="email" value={form.email} onChange={e => set('email', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Status</label>
            <select value={form.status} onChange={e => set('status', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm">
              <option value="active">Ativo</option>
              <option value="inactive">Inativo</option>
              <option value="suspended">Suspenso</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Observações</label>
          <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" />
        </div>
        <div className="flex gap-3 pt-4">
          <button type="button" onClick={() => router.push(`/clientes/${id}`)} className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent">Cancelar</button>
          <button type="submit" disabled={loading} className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2">
            {loading && <Loader2 size={14} className="animate-spin" />}Salvar
          </button>
        </div>
      </form>
    </div>
  );
}
