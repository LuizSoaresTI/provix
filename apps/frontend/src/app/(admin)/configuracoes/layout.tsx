'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';

/**
 * Rotas em /configuracoes/* usam APIs ISP (/api/isp/...) e exigem providerSlug no JWT.
 * Super Admin nao possui providerSlug — redireciona para o dashboard SaaS.
 */
export default function ConfiguracoesLayout({ children }: { children: React.ReactNode }) {
  const { isSuperAdmin, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [isSuperAdmin, loading, router]);

  if (loading || isSuperAdmin) {
    return null;
  }

  return children;
}
