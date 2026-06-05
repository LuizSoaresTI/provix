'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getContractModel, updateContractModel } from '@/lib/contract-models-api';
import VariablesHelper from '@/components/contract-models/VariablesHelper';

export default function EditarModeloPage() {
  const { id } = useParams();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<any>(null);

  useEffect(() => {
    if (id) getContractModel(id as string).then(r => setForm({ name: r.data.name, type: r.data.type, contractContent: r.data.contract_content || '', adhesionContent: r.data.adhesion_content || '' })).catch(() => {});
  }, [id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true);
    try { await updateContractModel(id as string, form); router.push('/financeiro/contratos'); }
    catch (err: any) { alert(err.response?.data?.message || 'Erro'); setLoading(false); }
  };

  if (!form) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;

  const inp = "w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none";

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Editar Modelo</h1>
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div><label className="block text-sm font-medium mb-1">Nome *</label><input required value={form.name} onChange={e => setForm({...form, name: e.target.value})} className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Tipo</label><select value={form.type} onChange={e => setForm({...form, type: e.target.value})} className={inp}><option value="residencial">Residencial</option><option value="empresarial">Empresarial</option><option value="rural">Rural</option><option value="outros">Outros</option></select></div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div><label className="block text-sm font-semibold mb-2 text-primary">Contrato</label><textarea value={form.contractContent} onChange={e => setForm({...form, contractContent: e.target.value})} rows={16} className={`${inp} font-mono text-xs`} /></div>
            <div><label className="block text-sm font-semibold mb-2 text-primary">Termo de Adesão</label><textarea value={form.adhesionContent} onChange={e => setForm({...form, adhesionContent: e.target.value})} rows={16} className={`${inp} font-mono text-xs`} /></div>
          </div>
          <div className="lg:col-span-1"><VariablesHelper /></div>
        </div>
        <div className="flex gap-3 mt-6 pt-4 border-t border-gray-200 dark:border-gray-700">
          <button type="button" onClick={() => router.push('/financeiro/contratos')} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Cancelar</button>
          <button type="submit" disabled={loading} className="px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Salvar</button>
        </div>
      </form>
    </div>
  );
}
