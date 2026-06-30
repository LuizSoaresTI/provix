'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Pencil } from 'lucide-react';
import {
  getPricingTiers,
  updatePricingTier,
  SaasPricingTier,
} from '@/lib/saas-pricing-tiers-api';

function formatInterval(tier: SaasPricingTier): string {
  if (tier.max_clients === null) return `${tier.min_clients}+`;
  return `${tier.min_clients} – ${tier.max_clients}`;
}

function formatPrice(price: number | null): string {
  if (price === null) return 'Negociado';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(price);
}

export default function PlanosPage() {
  const router = useRouter();
  const [tiers, setTiers] = useState<SaasPricingTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<SaasPricingTier | null>(null);
  const [editPrice, setEditPrice] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const fetchTiers = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getPricingTiers();
      setTiers(data || []);
    } catch {
      setTiers([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchTiers();
  }, [fetchTiers]);

  const openEdit = (tier: SaasPricingTier) => {
    setEditing(tier);
    setEditPrice(tier.price !== null ? String(tier.price) : '');
  };

  const handleSavePrice = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const price =
        editing.max_clients === null && editPrice.trim() === ''
          ? null
          : parseFloat(editPrice);
      if (price !== null && (!Number.isFinite(price) || price < 0)) {
        alert('Informe um preco valido');
        setSaving(false);
        return;
      }
      await updatePricingTier(editing.id, {
        price: editing.max_clients === null && editPrice.trim() === '' ? null : price,
      });
      setEditing(null);
      await fetchTiers();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      alert(err.response?.data?.message || 'Erro ao salvar');
    }
    setSaving(false);
  };

  const handleToggleActive = async (tier: SaasPricingTier) => {
    try {
      await updatePricingTier(tier.id, { isActive: !tier.is_active });
      await fetchTiers();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      alert(err.response?.data?.message || 'Erro ao alterar status');
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Faixas de Preco SaaS</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Precificacao por quantidade de clientes com contrato ativo
          </p>
        </div>
        <button
          type="button"
          onClick={() => router.push('/planos/novo')}
          className="px-4 py-2 border border-border rounded-md text-sm font-medium hover:bg-accent"
        >
          Nova faixa
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-muted-foreground" size={32} />
        </div>
      ) : (
        <div className="border border-border rounded-lg bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="text-left p-3 font-medium text-muted-foreground">Faixa</th>
                <th className="text-left p-3 font-medium text-muted-foreground">Clientes ativos</th>
                <th className="text-right p-3 font-medium text-muted-foreground">Preco mensal</th>
                <th className="text-left p-3 font-medium text-muted-foreground">Status</th>
                <th className="text-left p-3 font-medium text-muted-foreground">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {tiers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-muted-foreground">
                    Nenhuma faixa cadastrada. Execute a migration v033.
                  </td>
                </tr>
              ) : (
                tiers.map((tier) => (
                  <tr
                    key={tier.id}
                    className="border-b border-border last:border-0 hover:bg-muted/30"
                  >
                    <td className="p-3 font-medium">{tier.label}</td>
                    <td className="p-3">{formatInterval(tier)}</td>
                    <td className="p-3 text-right font-medium">{formatPrice(tier.price)}</td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(tier)}
                        className={`px-2 py-1 rounded text-xs font-medium ${
                          tier.is_active
                            ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300'
                            : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                        }`}
                      >
                        {tier.is_active ? 'Ativo' : 'Inativo'}
                      </button>
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => openEdit(tier)}
                        className="inline-flex items-center gap-1 text-primary text-xs hover:underline"
                      >
                        <Pencil size={12} />
                        Editar preco
                      </button>
                      <button
                        type="button"
                        onClick={() => router.push(`/planos/${tier.id}/editar`)}
                        className="ml-3 text-xs text-muted-foreground hover:underline"
                      >
                        Detalhes
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setEditing(null)}
        >
          <div
            className="bg-card border border-border rounded-lg p-6 w-full max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold mb-1">Editar preco — {editing.label}</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Clientes ativos: {formatInterval(editing)}
            </p>
            {editing.max_clients === null ? (
              <p className="text-sm text-amber-700 dark:text-amber-400 mb-3 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
                Faixa aberta (600+). Deixe vazio para manter como negociado.
              </p>
            ) : null}
            <label className="block text-sm font-medium mb-1">Preco mensal (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={editPrice}
              onChange={(e) => setEditPrice(e.target.value)}
              placeholder={editing.max_clients === null ? 'Negociado' : '0,00'}
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm mb-4"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSavePrice}
                disabled={saving}
                className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md text-sm disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
