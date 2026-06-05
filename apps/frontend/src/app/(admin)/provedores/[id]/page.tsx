'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Pencil, Upload } from 'lucide-react';
import { getProvider, uploadProviderLogo, updateProviderStatus } from '@/lib/providers-api';
import ProviderStatusBadge from '@/components/providers/ProviderStatusBadge';
import { Provider } from '@/types';

export default function ProviderDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [provider, setProvider] = useState<Provider | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (id) getProvider(id as string).then((r) => setProvider(r.data)).catch(() => {});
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
    return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;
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
            <h3 className="font-semibold mb-4">Plano SaaS</h3>
            {provider.saasPlan ? (
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-muted-foreground">Plano</dt><dd>{provider.saasPlan.name}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Preço mensal</dt><dd>R$ {provider.saasPlan.price_monthly}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Max clientes</dt><dd>{provider.saasPlan.max_clients}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Max usuários</dt><dd>{provider.saasPlan.max_users}</dd></div>
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">Nenhum plano atribuído</p>
            )}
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
