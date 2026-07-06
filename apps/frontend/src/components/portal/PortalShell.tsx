'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createPortalApi } from '@/lib/portal-api';
import PortalHeader from './PortalHeader';
import PortalSidebar from './PortalSidebar';
import SupportSessionBanner from './SupportSessionBanner';
import { PortalContext, PortalDashboardData } from './PortalContext';

export default function PortalShell({ children }: { children: React.ReactNode }) {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<PortalDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    if (!slug) return;
    setLoading(true);
    const api = createPortalApi(slug);
    api
      .get(`/portal/${slug}/dashboard`)
      .then((r) => setData(r.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <PortalContext.Provider value={{ slug, data, loading, refresh: load }}>
      <div className="portal-root">
        <SupportSessionBanner />
        <PortalHeader />
        <div className="portal-body">
          <PortalSidebar />
          <main className="portal-content">
            {loading ? (
              <div className="flex min-h-[40vh] items-center justify-center">
                <Loader2 className="animate-spin text-[#DC2626]" size={28} />
              </div>
            ) : (
              children
            )}
          </main>
        </div>
      </div>
    </PortalContext.Provider>
  );
}
