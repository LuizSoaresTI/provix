'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, ArrowLeft } from 'lucide-react';
import { getSaasBillingConfig, saveSaasBillingConfig } from '@/lib/saas-invoices-api';

type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';

const PIX_KEY_TYPES: { value: PixKeyType; label: string }[] = [
  { value: 'cpf', label: 'CPF' },
  { value: 'cnpj', label: 'CNPJ' },
  { value: 'email', label: 'E-mail' },
  { value: 'telefone', label: 'Telefone' },
  { value: 'aleatoria', label: 'Chave aleatoria' },
];

export default function FaturamentoConfiguracoesPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    pix_key: '',
    pix_key_type: 'email' as PixKeyType,
    merchant_name: '',
    merchant_city: '',
    merchant_address: '',
  });

  useEffect(() => {
    getSaasBillingConfig()
      .then((r) => {
        if (r.data) {
          setForm({
            pix_key: r.data.pix_key || '',
            pix_key_type: r.data.pix_key_type || 'email',
            merchant_name: r.data.merchant_name || '',
            merchant_city: r.data.merchant_city || '',
            merchant_address: r.data.merchant_address || '',
          });
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSaasBillingConfig(form);
      alert('Configuracao salva com sucesso');
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao salvar configuracao');
    }
    setSaving(false);
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <button
          type="button"
          onClick={() => router.push('/faturamento')}
          className="p-2 border border-border rounded-md hover:bg-accent"
          aria-label="Voltar"
        >
          <ArrowLeft size={16} />
        </button>
        <h1 className="text-2xl font-bold">Gateway Interno — Configuracao</h1>
      </div>

      <p className="text-sm text-muted-foreground mb-6 max-w-xl">
        Chave PIX fixa do NOC para cobranca dos provedores via faturas SaaS.
        O payload EMV e gerado em tempo real a partir destes dados.
      </p>

      <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Chave PIX *</label>
          <input
            type="text"
            required
            value={form.pix_key}
            onChange={(e) => setForm({ ...form, pix_key: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
            placeholder="Ex: financeiro@provix.com.br"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Tipo da chave *</label>
          <select
            required
            value={form.pix_key_type}
            onChange={(e) => setForm({ ...form, pix_key_type: e.target.value as PixKeyType })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
          >
            {PIX_KEY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">
            Nome do recebedor * <span className="text-muted-foreground font-normal">(max. 25 caracteres, padrao EMV)</span>
          </label>
          <input
            type="text"
            required
            maxLength={25}
            value={form.merchant_name}
            onChange={(e) => setForm({ ...form, merchant_name: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
            placeholder="Ex: PROVIX NOC"
          />
          <p className="text-xs text-muted-foreground mt-1">{form.merchant_name.length}/25</p>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">
            Endereco do NOC <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            type="text"
            maxLength={255}
            value={form.merchant_address}
            onChange={(e) => setForm({ ...form, merchant_address: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
            placeholder="Ex: Rua Exemplo, 100 — Centro — Natal/RN"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">
            Cidade * <span className="text-muted-foreground font-normal">(max. 15 caracteres, padrao EMV)</span>
          </label>
          <input
            type="text"
            required
            maxLength={15}
            value={form.merchant_city}
            onChange={(e) => setForm({ ...form, merchant_city: e.target.value })}
            className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
            placeholder="Ex: NATAL"
          />
          <p className="text-xs text-muted-foreground mt-1">{form.merchant_city.length}/15</p>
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
            disabled={saving}
            className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Salvar
          </button>
        </div>
      </form>
    </div>
  );
}
