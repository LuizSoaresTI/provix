'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { generateInvoice, generateBatch } from '@/lib/invoices-api';
import { getContracts } from '@/lib/isp-api';

export default function GerarFaturaPage() {
  const router = useRouter();
  const [contracts, setContracts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'individual' | 'batch'>('individual');
  const [form, setForm] = useState({ contractId: '', referenceMonth: '', discount: 0, notes: '' });
  const [batchMonth, setBatchMonth] = useState('');
  const [result, setResult] = useState<any>(null);

  useEffect(() => { getContracts({ status: 'active', limit: 200 }).then(r => setContracts(r.data.data)).catch(() => {}); }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true);
    try { await generateInvoice(form); router.push('/financeiro'); } catch (err: any) { alert(err.response?.data?.message || 'Erro'); setLoading(false); }
  };

  const handleBatch = async () => {
    if (!batchMonth) return;
    setLoading(true);
    try { const r = await generateBatch(batchMonth); setResult(r.data); } catch (err: any) { alert(err.response?.data?.message || 'Erro'); }
    setLoading(false);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Gerar Faturas</h1>
      <div className="flex gap-3 mb-6">
        <button onClick={() => setMode('individual')} className={`px-4 py-2 rounded-md text-sm font-medium ${mode === 'individual' ? 'bg-primary text-white' : 'border border-border hover:bg-accent'}`}>Individual</button>
        <button onClick={() => setMode('batch')} className={`px-4 py-2 rounded-md text-sm font-medium ${mode === 'batch' ? 'bg-primary text-white' : 'border border-border hover:bg-accent'}`}>Em Lote</button>
      </div>

      {mode === 'individual' ? (
        <form onSubmit={handleGenerate} className="max-w-xl space-y-4">
          <div><label className="block text-sm font-medium mb-1">Contrato *</label>
            <select required value={form.contractId} onChange={e => setForm({...form, contractId: e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm">
              <option value="">Selecione...</option>
              {contracts.map(c => <option key={c.id} value={c.id}>{c.client_name} — {c.plan_name} — R$ {c.price}</option>)}
            </select>
          </div>
          <div><label className="block text-sm font-medium mb-1">Mês de referência *</label><input type="month" required value={form.referenceMonth} onChange={e => setForm({...form, referenceMonth: e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm" /></div>
          <div><label className="block text-sm font-medium mb-1">Desconto (R$)</label><input type="number" step="0.01" min="0" value={form.discount} onChange={e => setForm({...form, discount: +e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm" /></div>
          <div><label className="block text-sm font-medium mb-1">Observações</label><textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm" /></div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => router.push('/financeiro')} className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent">Cancelar</button>
            <button type="submit" disabled={loading} className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Gerar Fatura</button>
          </div>
        </form>
      ) : (
        <div className="max-w-md space-y-4">
          <div><label className="block text-sm font-medium mb-1">Mês de referência *</label><input type="month" value={batchMonth} onChange={e => setBatchMonth(e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm" /></div>
          <button onClick={handleBatch} disabled={loading || !batchMonth} className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Gerar em Lote</button>
          {result && <div className="border border-border rounded-lg p-4 bg-card text-sm space-y-1">
            <p className="text-green-500">{result.generated} fatura(s) gerada(s)</p>
            <p className="text-amber-500">{result.skipped} já existiam (ignoradas)</p>
            {result.errors > 0 && <p className="text-red-500">{result.errors} erro(s)</p>}
          </div>}
        </div>
      )}
    </div>
  );
}
