'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { getPlan, updatePlan } from '@/lib/providers-api';

function toNumber(value: unknown): number {
  if (value == null || value === '') return 0;
  const n = typeof value === 'string' ? parseFloat(value) : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export default function EditarPlanoSaasPage() {
  const router = useRouter();
  const params = useParams();
  const planId = params.id as string;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    priceMonthly: 0,
    priceYearly: 0,
    maxClients: 100,
    maxUsers: 3,
    isActive: true,
  });

  const loadPlan = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getPlan(planId);
      setForm({
        name: data.name || '',
        priceMonthly: toNumber(data.price_monthly),
        priceYearly: toNumber(data.price_yearly),
        maxClients: data.max_clients ?? 100,
        maxUsers: data.max_users ?? 3,
        isActive: Boolean(data.is_active),
      });
    } catch {
      alert('Plano nao encontrado');
      router.push('/planos');
    } finally {
      setLoading(false);
    }
  }, [planId, router]);

  useEffect(() => {
    loadPlan();
  }, [loadPlan]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updatePlan(planId, {
        name: form.name,
        priceMonthly: form.priceMonthly,
        priceYearly: form.priceYearly,
        maxClients: form.maxClients,
        maxUsers: form.maxUsers,
        isActive: form.isActive,
      });
      alert('Plano atualizado com sucesso');
      router.push('/planos');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      alert(error.response?.data?.message || 'Erro ao salvar plano');
    } finally {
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
        Voltar para Planos SaaS
      </Link>

      <h1 className="text-2xl font-bold mb-6">Editar Plano</h1>

      <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Nome do plano *</label>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Preco mensal (R$) *</label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={form.priceMonthly}
              onChange={(e) => setForm({ ...form, priceMonthly: +e.target.value })}
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Preco anual (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.priceYearly}
              onChange={(e) => setForm({ ...form, priceYearly: +e.target.value })}
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Maximo de clientes</label>
            <input
              type="number"
              min="0"
              value={form.maxClients}
              onChange={(e) => setForm({ ...form, maxClients: +e.target.value })}
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Maximo de usuarios</label>
            <input
              type="number"
              min="0"
              value={form.maxUsers}
              onChange={(e) => setForm({ ...form, maxUsers: +e.target.value })}
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-md border border-border px-4 py-3">
          <div>
            <p className="text-sm font-medium">Status</p>
            <p className="text-xs text-muted-foreground">
              {form.isActive ? 'Plano ativo para novos provedores' : 'Plano inativo'}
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
