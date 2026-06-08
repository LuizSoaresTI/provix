'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { getPortalToken } from '@/lib/portal-utils';
import PortalShell from '@/components/portal/PortalShell';

export default function PortalAuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();

  useEffect(() => {
    if (!slug) return;
    const token = getPortalToken(slug);
    if (!token) {
      router.replace(`/${slug}/central/login`);
    }
  }, [slug, router]);

  return <PortalShell>{children}</PortalShell>;
}
