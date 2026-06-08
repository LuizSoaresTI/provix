'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function RedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const params = new URLSearchParams();
    params.set('tab', 'onus');
    const oltId = searchParams.get('olt_id');
    if (oltId) params.set('olt_id', oltId);
    router.replace(`/configuracoes/olts?${params.toString()}`);
  }, [router, searchParams]);

  return null;
}

export default function AuthorizedOnusRedirectPage() {
  return (
    <Suspense fallback={null}>
      <RedirectContent />
    </Suspense>
  );
}
