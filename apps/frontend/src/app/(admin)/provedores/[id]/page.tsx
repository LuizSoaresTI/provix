'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2, Pencil, Upload } from 'lucide-react';
import { getProvider, uploadProviderLogo, updateProviderStatus } from '@/lib/providers-api';
import {
  getProviderBillingSuggestion,
  BillingSuggestion,
} from '@/lib/saas-pricing-tiers-api';
import ProviderStatusBadge from '@/components/providers/ProviderStatusBadge';
import { Provider } from '@/types';

function formatTierPrice(price: number | null, negotiated: boolean): string {
  if (negotiated || price === null) return 'Negociado';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(price);
}

export default function ProviderDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [provider, setProvider] = useState<Provider | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingError, setBillingError] = useState(false);
  const [billingInfo, setBillingInfo] = useState<BillingSuggestion | null>(null);

  const loadProvider = () => {
    if (!id) return;
    setLoadError('');
    getProvider(id as string)
      .then((r) => setProvider(r.data))
      .catch((err: any) => {
        setProvider(null);
        const status = err.response?.status;
        if (status === 503) {
          setLoadError('Servico temporariamente indisponivel. O backend pode estar reiniciando — aguarde alguns segundos e tente novamente.');
        } else {
          setLoadError(err.response?.data?.message || 'Nao foi possivel carregar o provedor.');
        }
      });
  };

  useEffect(() => {
    loadProvider();
  }, [id]);

  useEffect(() => {
    if (!id) return;

    setBillingLoading(true);
    setBillingError(false);
    getProviderBillingSuggestion(id as string)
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
  }, [id]);

  const handleLogoUpload = async () => {
    if (!logoFile || !provider) return;
    setUploading(true);
    try {
      await uploadProviderLogo(provider.id, logoFile);
      const res = await getProvider(provider.id);
      setProvider(res.data);
      setLogoFile(null);
    } catch (e) {}
    setUploading(false);
  };

  const handleStatusChange = async (status: string) => {
    if (!provider) return;
    await updateProviderStatus(provider.id, status);
    const res = await getProvider(provider.id);
    setProvider(res.data);
  };

  if (!provider) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
        {loadError ? (
          <>
            <p className="max-w-md text-sm text-red-600">{loadError}</p>
            <button
              type="button"
              onClick={loadProvider}
              className="rounded-md bg-primary px-4 py-2 text-sm text-white hover:bg-primary-hover"
            >
              Tentar novamente
            </button>
          </>
        ) : (
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">{provider.company_name}</h1>
          <ProviderStatusBadge status={provider.status} />
        </div>
        <div className="flex gap-2">
          <button onClick={() => router.push(`/provedores/${provider.id}/editar`)} className="flex items-center gap-2 px-3 py-2 border border-border rounded-md text-sm hover:bg-accent">
            <Pencil size={14} /> Editar
          </button>
          <select
            value=""
            onChange={(e) => { if (e.target.value) handleStatusChange(e.target.value); }}
            className="px-3 py-2 border border-border rounded-md text-sm bg-background"
          >
            <option value="">Alterar status...</option>
            <option value="active">Ativar</option>
            <option value="suspended">Suspender</option>
            <option value="cancelled">Cancelar</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-border rounded-lg p-5 bg-card">
          <h3 className="font-semibold mb-4">Informações Gerais</h3>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Nome</dt><dd>{provider.company_name}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">CNPJ</dt><dd>{provider.cnpj || '-'}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">E-mail</dt><dd>{provider.email || '-'}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Telefone</dt><dd>{provider.phone || '-'}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Website</dt><dd>{provider.website || '-'}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Slug</dt><dd className="font-mono text-xs">{provider.slug}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Schema</dt><dd className="font-mono text-xs">{provider.db_schema}</dd></div>
          </dl>
        </div>

        <div className="space-y-6">
          <div className="border border-border rounded-lg p-5 bg-card">
            <h3 className="font-semibold mb-4">Faixa de Preco Atual</h3>
            {billingLoading ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 size={14} className="animate-spin" />
                Calculando...
              </p>
            ) : billingError ? (
              <p className="text-sm text-muted-foreground">
                Nao foi possivel calcular a faixa atual
              </p>
            ) : billingInfo ? (
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Faixa</dt>
                  <dd>{billingInfo.tierLabel}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Clientes ativos</dt>
                  <dd>{billingInfo.activeClients}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Valor mensal</dt>
                  <dd>{formatTierPrice(billingInfo.price, billingInfo.negotiated)}</dd>
                </div>
              </dl>
            ) : null}
          </div>

          <div className="border border-border rounded-lg p-5 bg-card">
            <h3 className="font-semibold mb-4">Logo</h3>
            {provider.logo_url && (
              <img src={`${process.env.NEXT_PUBLIC_API_URL?.replace('/api', '')}${provider.logo_url}`} alt="Logo" className="h-16 mb-3 rounded" />
            )}
            <div className="flex items-center gap-2">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                className="text-sm"
              />
              {logoFile && (
                <button onClick={handleLogoUpload} disabled={uploading} className="flex items-center gap-1 px-3 py-1 bg-primary text-white rounded text-xs">
                  <Upload size={12} /> {uploading ? 'Enviando...' : 'Enviar'}
                </button>
              )}
            </div>
          </div>

          <div className="border border-border rounded-lg p-5 bg-card">
            <h3 className="font-semibold mb-4">Datas</h3>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Cadastro</dt><dd>{new Date(provider.created_at).toLocaleDateString('pt-BR')}</dd></div>
              {provider.trial_ends_at && <div className="flex justify-between"><dt className="text-muted-foreground">Trial até</dt><dd>{new Date(provider.trial_ends_at).toLocaleDateString('pt-BR')}</dd></div>}
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
