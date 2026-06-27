'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ProviderForm from '@/components/providers/ProviderForm';
import ProviderAdminCredentials from '@/components/providers/ProviderAdminCredentials';
import { useToast } from '@/components/ui/Toast';
import { createProvider, CreateProviderResponse } from '@/lib/providers-api';

export default function NovoProvedorPage() {
  const router = useRouter();
  const toast = useToast();
  const [created, setCreated] = useState<CreateProviderResponse | null>(null);

  const handleSubmit = async (data: any) => {
    const res = await createProvider(data);
    const applied = res.data.migrationsApplied?.join(', ') || 'v001';
    toast.success(
      res.data.migrationsMessage ||
        `Provedor ${data.slug} criado! Schema inicializado (${applied}).`,
    );
    setCreated(res.data);
  };

  if (created) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Novo Provedor</h1>
        <ProviderAdminCredentials
          providerName={created.provider.company_name}
          adminAccess={created.adminAccess}
          onContinue={() => router.push(`/provedores/${created.provider.id}`)}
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
