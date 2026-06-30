'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { createPricingTier, getPricingTiers } from '@/lib/saas-pricing-tiers-api';

export default function NovaFaixaPrecoPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [suggestedMin, setSuggestedMin] = useState(0);
  const [form, setForm] = useState({
    label: '',
    minClients: 0,
    maxClients: '' as string | number,
    price: '' as string | number,
    isActive: true,
  });

  useEffect(() => {
    getPricingTiers()
      .then(({ data }) => {
        const sorted = [...(data || [])].sort((a, b) => a.min_clients - b.min_clients);
        const last = sorted[sorted.length - 1];
        if (last) {
          if (last.max_clients === null) {
            setSuggestedMin(-1);
          } else {
            const nextMin = last.max_clients + 1;
            setSuggestedMin(nextMin);
            setForm((f) => ({ ...f, minClients: nextMin }));
          }
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (suggestedMin === -1) {
      alert('Ja existe faixa aberta. Ajuste a faixa 600+ antes de adicionar outra.');
      return;
    }
    setSaving(true);
    try {
      await createPricingTier({
        label: form.label,
        minClients: form.minClients,
        maxClients: form.maxClients === '' ? null : Number(form.maxClients),
        price: form.price === '' ? null : Number(form.price),
        isActive: form.isActive,
      });
      router.push('/planos');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao criar faixa');
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-muted-foreground" size={32} />
      </div>
    );
  }

  return (
    <div>
      <Link
        href="/planos"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4"
      >
        <ArrowLeft size={16} />
        Voltar para faixas
      </Link>

      <h1 className="text-2xl font-bold mb-6">Nova faixa de preco</h1>

      {suggestedMin === -1 ? (
        <p className="text-sm text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 rounded-lg p-4 mb-4">
          Nao e possivel adicionar faixa: ja existe faixa aberta (600+).
        </p>
      ) : null}

      <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Label *</label>
          <input
            type="text"
            required
            maxLength={20}
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
            placeholder="ex: 601-700"
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Min clientes *</label>
            <input
              type="number"
              min={0}
              required
              value={form.minClients}
              onChange={(e) => setForm({ ...form, minClients: +e.target.value })}
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Max clientes (vazio = aberta)</label>
            <input
              type="number"
              min={0}
              value={form.maxClients}
              onChange={(e) => setForm({ ...form, maxClients: e.target.value })}
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
            />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Preco mensal (vazio = negociado)</label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
          />
        </div>
        <div className="flex gap-3 pt-4">
          <button
            type="button"
            onClick={() => router.push('/planos')}
            className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || suggestedMin === -1}
            className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Criar faixa
          </button>
        </div>
      </form>
    </div>
  );
}
