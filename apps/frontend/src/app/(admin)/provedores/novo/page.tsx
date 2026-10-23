'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import ProviderForm from '@/components/providers/ProviderForm';
import ProviderAdminCredentials from '@/components/providers/ProviderAdminCredentials';
import { useToast } from '@/components/ui/Toast';
import { createProvider, CreateProviderResponse } from '@/lib/providers-api';

export default function NovoProvedorPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = searchParams.get('return');
  const toast = useToast();
  const [created, setCreated] = useState<CreateProviderResponse | null>(null);

  const handleContinue = () => {
    if (returnTo) {
      const sep = returnTo.includes('?') ? '&' : '?';
      router.push(`${returnTo}${sep}slug=${encodeURIComponent(created!.provider.slug)}`);
      return;
    }
    router.push(`/provedores/${created!.provider.id}`);
  };

  const handleSubmit = async (data: any) => {
    try {
      const res = await createProvider(data);
      const applied = res.data.migrationsApplied?.join(', ') || 'v001';
      toast.success(
        res.data.migrationsMessage ||
          `Provedor ${data.slug} criado! Schema inicializado (${applied}).`,
      );
      setCreated(res.data);
    } catch (err: any) {
      const raw = err?.response?.data?.message;
      const text = Array.isArray(raw) ? raw.join(' ') : raw;
      const firstLine = String(text || 'Nao foi possivel cadastrar o provedor').split('\n')[0];
      toast.error(firstLine.slice(0, 280));
      throw err;
    }
  };

  if (created) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Novo Provedor</h1>
        <ProviderAdminCredentials
          providerName={created.provider.company_name}
          adminAccess={created.adminAccess}
          onContinue={handleContinue}
        />
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Novo Provedor</h1>
      <ProviderForm onSubmit={handleSubmit} />
    </div>
  );
}
