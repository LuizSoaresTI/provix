'use client';

import { useRouter } from 'next/navigation';
import ProviderForm from '@/components/providers/ProviderForm';
import { createProvider } from '@/lib/providers-api';

export default function NovoProvedorPage() {
  const router = useRouter();

  const handleSubmit = async (data: any) => {
    const res = await createProvider(data);
    router.push(`/provedores/${res.data.id}`);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Novo Provedor</h1>
      <ProviderForm onSubmit={handleSubmit} />
    </div>
  );
}
