'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import {
  getProviderBillingSuggestion,
  BillingSuggestion,
} from '@/lib/saas-pricing-tiers-api';

interface ProviderFormProps {
  initialData?: any;
  onSubmit: (data: any) => Promise<void>;
  isEdit?: boolean;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatTierPrice(price: number | null, negotiated: boolean): string {
  if (negotiated || price === null) return 'Negociado';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(price);
}

export default function ProviderForm({ initialData, onSubmit, isEdit }: ProviderFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingError, setBillingError] = useState(false);
  const [billingInfo, setBillingInfo] = useState<BillingSuggestion | null>(null);
  const [form, setForm] = useState({
    name: initialData?.company_name || '',
    slug: initialData?.slug || '',
    cnpj: initialData?.cnpj || '',
    contactEmail: initialData?.email || '',
    contactPhone: initialData?.phone || '',
    website: initialData?.website || '',
    timezone: initialData?.timezone || 'America/Fortaleza',
    currency: initialData?.currency || 'BRL',
  });

  const providerId = initialData?.id as string | undefined;
  const isEditMode = Boolean(isEdit && providerId);

  useEffect(() => {
    if (!isEditMode || !providerId) return;

    setBillingLoading(true);
    setBillingError(false);
    getProviderBillingSuggestion(providerId)
      .then(({ data }) => {
        setBillingInfo(data);
      })
      .catch(() => {
        setBillingInfo(null);
        setBillingError(true);
      })
      .finally(() => {
        setBillingLoading(false);
      });
  }, [isEditMode, providerId]);

  const handleNameChange = (value: string) => {
    setForm((f) => ({
      ...f,
      name: value,
      slug: isEdit ? f.slug : slugify(value),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { name, slug, cnpj, contactEmail, contactPhone, website, timezone, currency } = form;
      await onSubmit({ name, slug, cnpj, contactEmail, contactPhone, website, timezone, currency });
    } catch (err) {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">Nome da empresa *</label>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => handleNameChange(e.target.value)}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Slug *</label>
          <input
            type="text"
            required
            value={form.slug}
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
            readOnly={isEdit}
            className={`w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary ${isEdit ? 'opacity-60 cursor-not-allowed' : ''}`}
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">CNPJ</label>
          <input
            type="text"
            value={form.cnpj}
            onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
            placeholder="XX.XXX.XXX/XXXX-XX"
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">E-mail de contato</label>
          <input
            type="email"
            value={form.contactEmail}
            onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Telefone</label>
          <input
            type="text"
            value={form.contactPhone}
            onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Website</label>
          <input
            type="text"
            value={form.website}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-1">Faixa de cobranca</label>
          {isEditMode ? (
            <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm">
              {billingLoading ? (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 size={14} className="animate-spin" />
                  Calculando faixa atual...
                </p>
              ) : billingError ? (
                <p className="text-muted-foreground">
                  Nao foi possivel calcular a faixa atual
                </p>
              ) : billingInfo ? (
                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <dt className="text-xs text-muted-foreground">Faixa atual</dt>
                    <dd className="font-medium">{billingInfo.tierLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Clientes ativos</dt>
                    <dd className="font-medium">{billingInfo.activeClients}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Valor mensal</dt>
                    <dd className="font-medium">
                      {formatTierPrice(billingInfo.price, billingInfo.negotiated)}
                    </dd>
                  </div>
                </dl>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
              Faixa de cobranca automatica: o provedor inicia na faixa 0-99 (R$ 100,00) e
              evolui automaticamente conforme o numero de clientes ativos aumentar. Nao e
              necessario selecionar um plano.
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Fuso horario</label>
          <select
            value={form.timezone}
            onChange={(e) => setForm({ ...form, timezone: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
          >
            <option value="America/Fortaleza">America/Fortaleza</option>
            <option value="America/Sao_Paulo">America/Sao Paulo</option>
            <option value="America/Manaus">America/Manaus</option>
            <option value="America/Belem">America/Belém</option>
            <option value="America/Recife">America/Recife</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Moeda</label>
          <select
            value={form.currency}
            onChange={(e) => setForm({ ...form, currency: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
          >
            <option value="BRL">BRL</option>
            <option value="USD">USD</option>
          </select>
        </div>
      </div>

      <div className="flex gap-3 pt-4">
        <button
          type="button"
          onClick={() => router.push('/provedores')}
          className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent transition-colors"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium transition-colors disabled:opacity-50 flex items-center gap-2"
        >
          {loading && <Loader2 size={14} className="animate-spin" />}
          {isEdit ? 'Salvar' : 'Cadastrar'}
        </button>
      </div>
    </form>
  );
}
