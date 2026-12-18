'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { CompanyLogos } from '@/lib/api';
import { getPreRegistrationProvider, preRegistrationLogoUrl } from '@/lib/pre-registration-api';
import { useAuth } from '@/hooks/useAuth';
import SuperAdminSidebar from '@/components/layout/SuperAdminSidebar';
import ProviderSidebar from '@/components/layout/ProviderSidebar';
import TopBar from '@/components/layout/TopBar';
import { Footer } from '@/components/layout/Footer';
import { ToastProvider } from '@/components/ui/Toast';
import NocProviderSupportBanner from '@/components/layout/NocProviderSupportBanner';
import { canAccessPath, firstAllowedPath } from '@/lib/module-access';
import ProductTour from '@/components/tour/ProductTour';
import api from '@/lib/api';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, permissions, loading, isSuperAdmin } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const slug = user?.provider?.slug;
  const [brand, setBrand] = useState<{ slug: string; logos: CompanyLogos }>();
  const logos = brand?.slug === slug ? brand?.logos : undefined;
  const logoProps = {
    brandLogo: preRegistrationLogoUrl(logos?.logo_url),
    compactLogo: preRegistrationLogoUrl(logos?.logo_collapsed_url),
  };

  useEffect(() => {
    if (!slug || isSuperAdmin) return;
    let active = true;
    const onUpload = (event: Event) => {
      active = false;
      setBrand({ slug, logos: (event as CustomEvent<CompanyLogos>).detail });
    };
    window.addEventListener('provix:logo-updated', onUpload);
    getPreRegistrationProvider(slug)
      .then((logos) => {
        if (active) setBrand({ slug, logos });
      })
      .catch(() => {
        if (active) setBrand(undefined);
      });
    return () => {
      active = false;
      window.removeEventListener('provix:logo-updated', onUpload);
    };
  }, [slug, isSuperAdmin]);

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
  }, [isSuperAdmin, pathname]);

  useEffect(() => {
    if (!slug) return;
    const ping = () => {
      if (document.visibilityState !== 'visible') return;
      api.post('/isp/access-logs/presence').catch(() => undefined);
    };
    ping();
    const timer = window.setInterval(ping, 30000);
    document.addEventListener('visibilitychange', ping);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', ping);
    };
  }, [slug]);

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
      <div
        className="flex h-screen w-screen overflow-hidden"
        style={{ backgroundColor: 'var(--page-bg)' }}
      >
        {/* Backdrop mobile */}
        {mobileOpen && (
          <button
            type="button"
            aria-label="Fechar menu"
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden"
            onClick={closeMobile}
          />
        )}

        {/* Drawer mobile */}
        <div
          className={`fixed inset-y-0 left-0 z-50 h-screen py-2 pl-2 transition-transform duration-200 lg:hidden ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {isSuperAdmin ? (
            <SuperAdminSidebar onNavigate={closeMobile} isMobileDrawer />
          ) : (
            <ProviderSidebar {...logoProps} onNavigate={closeMobile} isMobileDrawer />
          )}
        </div>

        {/* Sidebar desktop flutuante com rolagem independente */}
        <div className="hidden h-screen flex-shrink-0 p-3 pr-0 lg:flex">
          {isSuperAdmin ? <SuperAdminSidebar /> : <ProviderSidebar {...logoProps} />}
        </div>

        {/* Área principal com rolagem independente da sidebar */}
        <div
          id="provix-main-stage"
          className="relative flex h-screen min-w-0 flex-1 flex-col overflow-hidden"
        >
          <TopBar onMenuClick={() => setMobileOpen(true)} />
          {!isSuperAdmin && <ProductTour openSidebar={() => setMobileOpen(true)} />}
          <NocProviderSupportBanner />
          <main className="provix-uppercase-form custom-scrollbar flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-4 pb-8 pt-2 sm:px-6 lg:px-7">
            <div className="flex-1">{children}</div>
            <Footer />
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
