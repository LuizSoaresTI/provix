'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/hooks/useAuth';
import IspTotpPanel from '@/components/isp/IspTotpPanel';

export default function ProviderMinhaContaPage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (authLoading) return;
    if (isSuperAdmin) {
      router.replace('/super-admin/minha-conta');
    }
  }, [authLoading, isSuperAdmin, router]);

  if (authLoading || isSuperAdmin) return null;

  return (
    <div>
      <PageHeader
        title="Minha Conta"
        subtitle="Autenticacao de dois fatores (TOTP) desta conta."
      />
      <IspTotpPanel />
    </div>
  );
}
