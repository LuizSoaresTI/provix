'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { firstAllowedPath } from '@/lib/module-access';

export default function Home() {
  const { user, loading, isSuperAdmin, permissions } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.push('/login');
    } else if (isSuperAdmin) {
      router.push('/dashboard');
    } else {
      router.push(firstAllowedPath(permissions));
    }
  }, [user, loading, isSuperAdmin, permissions, router]);

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
    </div>
  );
}
