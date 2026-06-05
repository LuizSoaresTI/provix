'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import ProviderForm from '@/components/providers/ProviderForm';
import { getProvider, updateProvider } from '@/lib/providers-api';
import { Provider } from '@/types';

export default function EditarProvedorPage() {
  const { id } = useParams();
  const router = useRouter();
  const [provider, setProvider] = useState<Provider | null>(null);

  useEffect(() => {
    if (id) getProvider(id as string).then((r) => setProvider(r.data)).catch(() => {});
  }, [id]);

  const handleSubmit = async (data: any) => {
    await updateProvider(id as string, data);
    router.push(`/provedores/${id}`);
  };

  if (!provider) {
    return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Editar Provedor</h1>
      <ProviderForm initialData={provider} onSubmit={handleSubmit} isEdit />
    </div>
  );
}
