'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { exchangePortalSupportToken } from '@/lib/portal-api';
import { setPortalSession, setPortalSupportSession } from '@/lib/portal-utils';

function SuporteAcessoContent() {
  const { slug } = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) return;
    const token = searchParams.get('token')?.trim();
    if (!token) {
      setError(
        'Este link de acesso expirou ou ja foi utilizado. Solicite um novo acesso a equipe responsavel.',
      );
      return;
    }

    let cancelled = false;

    exchangePortalSupportToken(slug, token)
      .then((data) => {
        if (cancelled) return;
        setPortalSession(slug, data.access_token, data.client_name);
        setPortalSupportSession(slug);
        router.replace(`/${slug}/central`);
      })
      .catch(() => {
        if (cancelled) return;
        setError(
          'Este link de acesso expirou ou ja foi utilizado. Solicite um novo acesso a equipe responsavel.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [slug, searchParams, router]);

  if (error) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 text-center">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
          <p className="text-sm leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-gray-600">
        <Loader2 className="animate-spin text-[#DC2626]" size={32} />
        <p className="text-sm">Preparando acesso de suporte...</p>
      </div>
    </div>
  );
}

export default function SuporteAcessoPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="animate-spin text-[#DC2626]" size={32} />
        </div>
      }
    >
      <SuporteAcessoContent />
    </Suspense>
  );
}
