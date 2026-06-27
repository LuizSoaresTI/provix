'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getToken } from '@/lib/auth';
import StockItemScanPanel from '@/components/stock/StockItemScanPanel';

type Props = {
  params: { codigo: string };
};

export default function StockPublicItemPage({ params }: Props) {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const decodedCode = decodeURIComponent(params.codigo);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace(`/login?redirect=${encodeURIComponent(`/e/${decodedCode}`)}`);
      setAuthed(false);
    } else {
      setAuthed(true);
    }
    setChecking(false);
  }, [router, decodedCode]);

  if (checking || !authed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a]">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] px-4 py-6 text-gray-100">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="text-center">
          <span className="text-xl font-bold text-[#DC2626]">Provix Estoque</span>
          <p className="mt-1 text-sm text-gray-400">Item identificado por QR Code</p>
        </div>
        <StockItemScanPanel
          tombamentoCode={decodedCode}
          onRetry={() => router.push('/estoque/leitura')}
        />
      </div>
    </div>
  );
}
