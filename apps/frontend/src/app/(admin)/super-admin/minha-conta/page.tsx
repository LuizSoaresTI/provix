'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/hooks/useAuth';
import SuperAdminTotpPanel from '@/components/super-admin/SuperAdminTotpPanel';

export default function SuperAdminMinhaContaPage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [authLoading, isSuperAdmin, router]);

  if (authLoading || !isSuperAdmin) return null;

  return (
    <div>
      <PageHeader
        title="Minha Conta"
        subtitle="Autenticacao de dois fatores (TOTP) desta conta super_admin."
      />
      <SuperAdminTotpPanel />
    </div>
  );
}
