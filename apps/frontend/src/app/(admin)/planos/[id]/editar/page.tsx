'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { getPricingTier, updatePricingTier } from '@/lib/saas-pricing-tiers-api';

export default function EditarFaixaPrecoPage() {
  const router = useRouter();
  const params = useParams();
  const tierId = Number(params.id);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    label: '',
    minClients: 0,
    maxClients: '' as string | number,
    price: '' as string | number,
    isActive: true,
  });

  const loadTier = useCallback(async () => {
    if (!Number.isFinite(tierId) || tierId <= 0) {
      router.push('/planos');
      return;
    }
    setLoading(true);
    try {
      const { data } = await getPricingTier(tierId);
      setForm({
        label: data.label,
        minClients: data.min_clients,
        maxClients: data.max_clients ?? '',
        price: data.price !== null ? data.price : '',
        isActive: Boolean(data.is_active),
      });
    } catch {
      alert('Faixa nao encontrada');
      router.push('/planos');
    } finally {
      setLoading(false);
    }
  }, [tierId, router]);

  useEffect(() => {
    loadTier();
  }, [loadTier]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updatePricingTier(tierId, {
        label: form.label,
        minClients: form.minClients,
        maxClients: form.maxClients === '' ? null : Number(form.maxClients),
        price: form.price === '' ? null : Number(form.price),
        isActive: form.isActive,
      });
      alert('Faixa atualizada com sucesso');
      router.push('/planos');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao salvar faixa');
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

      <h1 className="text-2xl font-bold mb-6">Editar faixa de preco</h1>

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
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Min clientes</label>
            <input
              type="number"
              min={0}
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
        </div>

        <div className="flex items-center justify-between rounded-md border border-border px-4 py-3">
          <div>
            <p className="text-sm font-medium">Status</p>
            <p className="text-xs text-muted-foreground">
              {form.isActive ? 'Faixa ativa para calculo de cobranca' : 'Faixa inativa'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={form.isActive}
            onClick={() => setForm({ ...form, isActive: !form.isActive })}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              form.isActive ? 'bg-[#DC2626]' : 'bg-gray-400'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                form.isActive ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <p className="text-xs text-muted-foreground">
          Alteracoes em min/max exigem faixas contiguas sem buracos ou sobreposicao.
        </p>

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
            disabled={saving}
            className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Salvar alteracoes
          </button>
        </div>
      </form>
    </div>
  );
}
