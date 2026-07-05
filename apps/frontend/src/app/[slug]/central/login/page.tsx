'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getPortalProviderInfo, portalLogin } from '@/lib/portal-api';
import { assetUrl, formatCpfCnpj, formatPortalContactPhone, portalContactTelHref, setPortalSession } from '@/lib/portal-utils';

export default function PortalLoginPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [provider, setProvider] = useState<any>(null);

  useEffect(() => {
    if (!slug) return;
    getPortalProviderInfo(slug)
      .then(setProvider)
      .catch(() => setError('Provedor nao encontrado'));
  }, [slug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await portalLogin(slug, cpfCnpj.replace(/\D/g, ''), password);
      setPortalSession(slug, data.access_token, data.client_name);
      router.push(`/${slug}/central`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'CPF/CNPJ ou senha incorretos');
    } finally {
      setLoading(false);
    }
  };

  const contactRaw = provider?.whatsapp || provider?.phone;
  const contact = formatPortalContactPhone(contactRaw);
  const contactTel = portalContactTelHref(contactRaw);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[400px] flex-col justify-center px-4 py-8">
      <div className="rounded-2xl bg-white p-6 shadow-sm">
        <div className="mb-6 text-center">
          {provider?.logo_url ? (
            <img
              src={assetUrl(provider.logo_url) || ''}
              alt={provider.trade_name}
              className="mx-auto mb-4 h-24 w-auto max-w-[220px] rounded-xl object-contain"
            />
          ) : (
            <div className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-xl bg-[#DC2626] text-3xl font-bold text-white">
              {(provider?.trade_name || slug || 'P').slice(0, 1).toUpperCase()}
            </div>
          )}
          <h1 className="text-lg font-semibold">Central do Cliente</h1>
          <p className="mt-1 text-sm uppercase tracking-wide text-gray-500">
            {provider?.trade_name || slug}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">CPF ou CNPJ</label>
            <input
              type="text"
              name="username"
              autoComplete="username"
              inputMode="numeric"
              value={cpfCnpj}
              onChange={(e) => setCpfCnpj(formatCpfCnpj(e.target.value))}
              className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm"
              placeholder="000.000.000-00"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">Senha</label>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm"
              placeholder="Senha da central"
              required
              minLength={6}
            />
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            Entrar
          </button>
        </form>

        {contact && (
          <p className="mt-6 text-center text-xs text-gray-500">
            Problemas para acessar?
            <br />
            Entre em contato:{' '}
            {contactTel ? (
              <a href={contactTel} className="text-[#DC2626] hover:underline">
                {contact}
              </a>
            ) : (
              contact
            )}
          </p>
        )}
      </div>
    </div>
  );
}
