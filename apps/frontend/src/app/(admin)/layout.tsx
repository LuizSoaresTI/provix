'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import SuperAdminSidebar from '@/components/layout/SuperAdminSidebar';
import ProviderSidebar from '@/components/layout/ProviderSidebar';
import TopBar from '@/components/layout/TopBar';
import { Footer } from '@/components/layout/Footer';
import { ToastProvider } from '@/components/ui/Toast';
import NocProviderSupportBanner from '@/components/layout/NocProviderSupportBanner';
import { canAccessPath, firstAllowedPath } from '@/lib/module-access';
import ProductTour from '@/components/tour/ProductTour';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, permissions, loading, isSuperAdmin } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.push('/login');
    }
  }, [user, loading, router]);

  useEffect(() => {
    if (loading || !user || isSuperAdmin) return;
    if (!canAccessPath(permissions, pathname)) {
      const dest = firstAllowedPath(permissions);
      if (dest !== pathname) {
        router.replace(dest);
      }
    }
  }, [loading, user, isSuperAdmin, permissions, pathname, router]);

  useEffect(() => {
    setMobileOpen(false);
  }, [isSuperAdmin]);

  if (loading || !user) return null;

  if (!isSuperAdmin && !canAccessPath(permissions, pathname)) {
    if (firstAllowedPath(permissions) === pathname) {
      return (
        <div className="flex min-h-screen items-center justify-center p-6 text-center text-sm text-gray-500">
          Sem permissao para acessar este modulo. Peca ao administrador para revisar suas permissoes.
        </div>
      );
    }
    return null;
  }

  const closeMobile = () => setMobileOpen(false);

  return (
    <ToastProvider>
    <div className="flex min-h-screen overflow-x-hidden" style={{ backgroundColor: 'var(--page-bg)' }}>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Fechar menu"
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={closeMobile}
        />
      )}

      <div
        className={`fixed inset-y-0 left-0 z-50 flex-shrink-0 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {isSuperAdmin ? (
          <SuperAdminSidebar onNavigate={closeMobile} />
        ) : (
          <ProviderSidebar onNavigate={closeMobile} />
        )}
      </div>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <TopBar onMenuClick={() => setMobileOpen(true)} />
        {!isSuperAdmin && <ProductTour openSidebar={() => setMobileOpen(true)} />}
        <NocProviderSupportBanner />
        <main className="provix-uppercase-form flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4 sm:p-6">
          <div className="flex-1">{children}</div>
          <Footer />
        </main>
      </div>
    </div>
    </ToastProvider>
  );
}
