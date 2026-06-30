'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { generateSaasInvoice } from '@/lib/saas-invoices-api';
import { getProviders } from '@/lib/providers-api';
import { getProviderBillingSuggestion } from '@/lib/saas-pricing-tiers-api';

export default function GerarFaturaSaasPage() {
  const router = useRouter();
  const [providers, setProviders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [billingInfo, setBillingInfo] = useState<{
    activeClients: number;
    tierLabel: string;
    negotiated: boolean;
  } | null>(null);
  const [form, setForm] = useState({
    providerId: '',
    referenceMonth: '',
    amount: 0,
    dueDate: '',
    notes: '',
  });

  useEffect(() => {
    getProviders({ limit: 100 })
      .then((r) => setProviders(r.data.data))
      .catch(() => {});
  }, []);

  const handleProviderChange = async (pid: string) => {
    setForm((prev) => ({ ...prev, providerId: pid, amount: 0 }));
    setBillingInfo(null);

    if (!pid) return;

    setSuggestionLoading(true);
    try {
      const { data } = await getProviderBillingSuggestion(pid);
      setBillingInfo({
        activeClients: data.activeClients,
        tierLabel: data.tierLabel,
        negotiated: data.negotiated,
      });
      setForm((prev) => ({
        ...prev,
        providerId: pid,
        amount: data.negotiated ? 0 : data.price ?? 0,
      }));
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      alert(err.response?.data?.message || 'Erro ao calcular sugestao de cobranca');
    }
    setSuggestionLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await generateSaasInvoice(form);
      router.push('/faturamento');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro');
      setLoading(false);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Gerar Fatura SaaS</h1>
      <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Provedor *</label>
          <select
            required
            value={form.providerId}
            onChange={(e) => handleProviderChange(e.target.value)}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
          >
            <option value="">Selecione...</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.company_name} ({p.slug})
              </option>
            ))}
          </select>
          {suggestionLoading && (
            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
              <Loader2 size={12} className="animate-spin" />
              Calculando faixa...
            </p>
          )}
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Mes de referencia *</label>
          <input
            type="month"
            required
            value={form.referenceMonth}
            onChange={(e) => setForm({ ...form, referenceMonth: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Valor (R$) *</label>
          <input
            type="number"
            step="0.01"
            min="0"
            required
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: +e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
          />
          {billingInfo?.negotiated && (
            <p className="text-sm text-amber-700 dark:text-amber-400 mt-2 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
              Faixa 600+ — valor negociado, preencha manualmente
            </p>
          )}
          {billingInfo && (
            <p className="text-xs text-muted-foreground mt-2">
              Faixa identificada: <strong>{billingInfo.tierLabel}</strong> —{' '}
              {billingInfo.activeClients} cliente(s) com contrato ativo
            </p>
          )}
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Data de vencimento *</label>
          <input
            type="date"
            required
            value={form.dueDate}
            onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Observacoes</label>
          <textarea
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            rows={2}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
          />
        </div>
        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={() => router.push('/faturamento')}
            className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2"
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            Gerar Fatura
          </button>
        </div>
      </form>
    </div>
  );
}
